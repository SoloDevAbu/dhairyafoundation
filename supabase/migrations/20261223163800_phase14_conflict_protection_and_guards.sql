-- ============================================================================
-- Phase 14, Migration 3 (Task 14.3): Schedule Conflict Protection,
-- btree_gist Temporal Exclusion Constraints & Legacy Live-Ride Compatibility
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Install `btree_gist` in `extensions` Schema
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 2. Scheduled Booking Resource Blocks (`public.booking_schedule_blocks`)
--    Enforces disjoint [start, end) half-open occupancy intervals per rider,
--    per ambulance vehicle, and per requesting user while unreleased.
-- ----------------------------------------------------------------------------
CREATE TABLE public.booking_schedule_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  ambulance_id uuid NOT NULL REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  occupied_range tstzrange NOT NULL,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_booking_schedule_blocks_nonempty CHECK (NOT isempty(occupied_range)),
  CONSTRAINT chk_booking_schedule_blocks_bounded CHECK (
    NOT lower_inf(occupied_range) AND NOT upper_inf(occupied_range)
  ),
  CONSTRAINT chk_booking_schedule_blocks_half_open CHECK (
    lower_inc(occupied_range) AND NOT upper_inc(occupied_range)
  ),
  CONSTRAINT booking_schedule_blocks_rider_excl
    EXCLUDE USING gist (rider_id WITH =, occupied_range WITH &&)
    WHERE (released_at IS NULL),
  CONSTRAINT booking_schedule_blocks_vehicle_excl
    EXCLUDE USING gist (ambulance_id WITH =, occupied_range WITH &&)
    WHERE (released_at IS NULL),
  CONSTRAINT booking_schedule_blocks_user_excl
    EXCLUDE USING gist (user_id WITH =, occupied_range WITH &&)
    WHERE (released_at IS NULL)
);

CREATE INDEX idx_booking_schedule_blocks_rider_active
  ON public.booking_schedule_blocks (rider_id)
  WHERE released_at IS NULL;

CREATE INDEX idx_booking_schedule_blocks_vehicle_active
  ON public.booking_schedule_blocks (ambulance_id)
  WHERE released_at IS NULL;

CREATE INDEX idx_booking_schedule_blocks_user_active
  ON public.booking_schedule_blocks (user_id)
  WHERE released_at IS NULL;

CREATE TRIGGER trg_booking_schedule_blocks_set_updated_at
  BEFORE UPDATE ON public.booking_schedule_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.booking_schedule_blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.booking_schedule_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.booking_schedule_blocks TO authenticated, service_role;
GRANT ALL ON TABLE public.booking_schedule_blocks TO service_role;

CREATE POLICY booking_schedule_blocks_select_party_or_admin
  ON public.booking_schedule_blocks
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 3. Bidirectional Legacy Live-Ride Compatibility Guards
--    Preserve existing `idx_bookings_one_active_per_rider` and
--    `idx_bookings_one_active_per_user` intact until Phase 17 introduces V2
--    confirmation, while preventing any simultaneous live overlap between
--    legacy active rides and active `booking_schedule_blocks`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_schedule_block_vs_legacy_live_ride()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_turnaround_min integer := 30;
  v_live_window tstzrange;
BEGIN
  IF NEW.released_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(s.turnaround_minutes, 30)
  INTO v_turnaround_min
  FROM public.service_settings s
  WHERE s.id = 1;

  v_live_window := tstzrange(now(), now() + make_interval(mins => v_turnaround_min), '[)');

  -- Only check legacy live rides if the block touches the immediate live window;
  -- ongoing legacy rides do NOT block future scheduled reservations.
  IF NEW.occupied_range && v_live_window THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id <> NEW.booking_id
        AND b.assigned_rider_id = NEW.rider_id
        AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
    ) THEN
      RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Rider is currently assigned to an active live ride.'
        USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id <> NEW.booking_id
        AND b.user_id = NEW.user_id
        AND b.status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')
    ) THEN
      RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] User already has an active live ambulance booking.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_booking_schedule_blocks_legacy_live_guard
  BEFORE INSERT OR UPDATE ON public.booking_schedule_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_schedule_block_vs_legacy_live_ride();

CREATE OR REPLACE FUNCTION public.guard_legacy_booking_vs_schedule_block()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_turnaround_min integer := 30;
  v_live_window tstzrange;
BEGIN
  IF NEW.status NOT IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress') THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(s.turnaround_minutes, 30)
  INTO v_turnaround_min
  FROM public.service_settings s
  WHERE s.id = 1;

  v_live_window := tstzrange(now(), now() + make_interval(mins => v_turnaround_min), '[)');

  IF NEW.assigned_rider_id IS NOT NULL
     AND NEW.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
     AND EXISTS (
       SELECT 1
       FROM public.booking_schedule_blocks bsb
       WHERE bsb.booking_id <> NEW.id
         AND bsb.rider_id = NEW.assigned_rider_id
         AND bsb.released_at IS NULL
         AND bsb.occupied_range && v_live_window
     )
  THEN
    RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Rider has an active scheduled booking during this live window.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.booking_schedule_blocks bsb
    WHERE bsb.booking_id <> NEW.id
      AND bsb.user_id = NEW.user_id
      AND bsb.released_at IS NULL
      AND bsb.occupied_range && v_live_window
  ) THEN
    RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] User has an active scheduled booking during this live window.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_schedule_block_live_guard
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_legacy_booking_vs_schedule_block();

-- ----------------------------------------------------------------------------
-- 4. End-of-Migration 100% RLS Completeness Assertion
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_unprotected text[];
  v_table_count integer;
BEGIN
  SELECT
    count(*),
    array_agg(c.relname::text ORDER BY c.relname) FILTER (WHERE c.relrowsecurity = false)
  INTO v_table_count, v_unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p');

  IF v_table_count = 0 THEN
    RAISE EXCEPTION 'Expected tables in public schema, found 0.';
  END IF;

  IF v_unprotected IS NOT NULL AND array_length(v_unprotected, 1) > 0 THEN
    RAISE EXCEPTION 'RLS NOT ENABLED on public table(s): %', array_to_string(v_unprotected, ', ');
  END IF;

  RAISE NOTICE 'Phase 14 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
