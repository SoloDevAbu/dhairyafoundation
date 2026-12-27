-- ============================================================================
-- Phase 17, Migration 2 (Task 17.1b): Extend Bookings for V2 Scheduled Trips,
-- Cross-Entity Integrity, Model-Scoped Active Indexes & State Machine
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend `public.bookings` with V2 Columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.ambulance_requests (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS selected_response_id uuid REFERENCES public.driver_responses (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS ambulance_id uuid REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS city_id uuid REFERENCES public.service_cities (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS scheduled_start_at timestamptz,
  ADD COLUMN IF NOT EXISTS expected_end_at timestamptz,
  ADD COLUMN IF NOT EXISTS schedule_revision integer NOT NULL DEFAULT 1
    CHECK (schedule_revision >= 1),
  ADD COLUMN IF NOT EXISTS cancelled_by_role text
    CHECK (cancelled_by_role IS NULL OR cancelled_by_role IN ('user', 'rider', 'admin'));

-- Update dispatch_mode CHECK constraint to allow 'user_selected'
DO $$
DECLARE
  v_con_name text;
BEGIN
  FOR v_con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'bookings'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%dispatch_mode%'
  LOOP
    EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I', v_con_name);
  END LOOP;
END $$;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_dispatch_mode_check
  CHECK (dispatch_mode IN ('auto', 'manual_admin', 'user_selected'));

-- Enforce all-or-nothing V2 link & schedule integrity
ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS chk_bookings_v2_link_integrity;

ALTER TABLE public.bookings
  ADD CONSTRAINT chk_bookings_v2_link_integrity CHECK (
    (
      dispatch_mode IN ('auto', 'manual_admin')
      AND request_id IS NULL
      AND selected_response_id IS NULL
      AND ambulance_id IS NULL
      AND city_id IS NULL
      AND scheduled_start_at IS NULL
      AND expected_end_at IS NULL
    )
    OR (
      dispatch_mode = 'user_selected'
      AND request_id IS NOT NULL
      AND selected_response_id IS NOT NULL
      AND assigned_rider_id IS NOT NULL
      AND ambulance_id IS NOT NULL
      AND city_id IS NOT NULL
      AND scheduled_start_at IS NOT NULL
      AND expected_end_at IS NOT NULL
      AND expected_end_at > scheduled_start_at
    )
  );

-- Enforce strict separation between legacy and V2 statuses
ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS chk_bookings_status_matches_model;

ALTER TABLE public.bookings
  ADD CONSTRAINT chk_bookings_status_matches_model CHECK (
    (
      dispatch_mode IN ('auto', 'manual_admin')
      AND status IN (
        'requested',
        'offering',
        'accepted',
        'arrived_at_pickup',
        'in_progress',
        'completed',
        'no_rider_available',
        'cancelled_by_user',
        'cancelled_by_rider',
        'cancelled_by_admin',
        'expired'
      )
    )
    OR (
      dispatch_mode = 'user_selected'
      AND status IN (
        'confirmed',
        'driver_en_route',
        'arrived_at_pickup',
        'in_progress',
        'completed',
        'cancelled',
        'no_show'
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Partial Unique Indexes for V2 Winner Uniqueness & Model-Scoped Active Rides
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_v2_one_per_request
  ON public.bookings (request_id)
  WHERE request_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_v2_one_per_response
  ON public.bookings (selected_response_id)
  WHERE selected_response_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_v2_city_scheduled
  ON public.bookings (city_id, scheduled_start_at DESC)
  WHERE dispatch_mode = 'user_selected';

CREATE INDEX IF NOT EXISTS idx_bookings_v2_rider_scheduled
  ON public.bookings (assigned_rider_id, scheduled_start_at ASC)
  WHERE dispatch_mode = 'user_selected';

-- Re-scope legacy active-booking indexes to legacy dispatch modes only
DROP INDEX IF EXISTS public.idx_bookings_one_active_per_rider;
CREATE UNIQUE INDEX idx_bookings_one_active_per_rider
  ON public.bookings (assigned_rider_id)
  WHERE assigned_rider_id IS NOT NULL
    AND dispatch_mode IN ('auto', 'manual_admin')
    AND status IN ('accepted', 'arrived_at_pickup', 'in_progress');

DROP INDEX IF EXISTS public.idx_bookings_one_active_per_user;
CREATE UNIQUE INDEX idx_bookings_one_active_per_user
  ON public.bookings (user_id)
  WHERE dispatch_mode IN ('auto', 'manual_admin')
    AND status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress');

-- Enforce at most ONE live journey per rider, vehicle, and user across BOTH models
-- while allowing multiple future non-overlapping `confirmed` V2 bookings.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_live_journey_per_rider
  ON public.bookings (assigned_rider_id)
  WHERE assigned_rider_id IS NOT NULL
    AND status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress');

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_live_journey_per_vehicle
  ON public.bookings (ambulance_id)
  WHERE ambulance_id IS NOT NULL
    AND status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress');

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_live_journey_per_user
  ON public.bookings (user_id)
  WHERE status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress');

-- ----------------------------------------------------------------------------
-- 3. Cross-Entity Validation Trigger for V2 Bookings
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_booking_v2_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_req public.ambulance_requests%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_amb public.ambulances%ROWTYPE;
BEGIN
  IF NEW.dispatch_mode <> 'user_selected' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.request_id IS DISTINCT FROM OLD.request_id
       OR NEW.selected_response_id IS DISTINCT FROM OLD.selected_response_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.assigned_rider_id IS DISTINCT FROM OLD.assigned_rider_id
       OR NEW.ambulance_id IS DISTINCT FROM OLD.ambulance_id
       OR NEW.city_id IS DISTINCT FROM OLD.city_id
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] V2 booking identity, request, response, driver, vehicle, and city links are immutable.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = NEW.request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.user_id IS DISTINCT FROM NEW.user_id THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking user_id does not match ambulance_requests.user_id.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.city_id IS DISTINCT FROM NEW.city_id THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking city_id does not match ambulance_requests.city_id.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = NEW.selected_response_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked driver response not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.request_id IS DISTINCT FROM NEW.request_id
     OR v_resp.rider_id IS DISTINCT FROM NEW.assigned_rider_id
     OR v_resp.ambulance_id IS DISTINCT FROM NEW.ambulance_id
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking links do not match driver_responses (request_id, rider_id, or ambulance_id).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.status NOT IN ('accepted', 'selected') THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Booking cannot reference driver response in status %.', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_amb
  FROM public.ambulances a
  WHERE a.id = NEW.ambulance_id;

  IF NOT FOUND OR v_amb.rider_id IS DISTINCT FROM NEW.assigned_rider_id THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Linked ambulance does not belong to assigned_rider_id.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_validate_v2_links ON public.bookings;
CREATE TRIGGER trg_bookings_validate_v2_links
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_booking_v2_links();

-- ----------------------------------------------------------------------------
-- 4. Update `enforce_booking_state_machine()` for Legacy + V2 Transitions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_booking_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  -- Disallow cross-model dispatch_mode switching
  IF NEW.dispatch_mode IS DISTINCT FROM OLD.dispatch_mode THEN
    IF NOT (
      OLD.dispatch_mode IN ('auto', 'manual_admin')
      AND NEW.dispatch_mode IN ('auto', 'manual_admin')
    ) THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot switch booking dispatch_mode between legacy and V2 (% -> %).',
        OLD.dispatch_mode,
        NEW.dispatch_mode
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.status = OLD.status THEN
    IF NEW.dispatch_mode IN ('auto', 'manual_admin')
       AND NEW.status = 'accepted'
       AND NEW.assigned_rider_id IS DISTINCT FROM OLD.assigned_rider_id
    THEN
      NEW.accepted_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.dispatch_mode = 'user_selected' THEN
    CASE OLD.status
      WHEN 'confirmed' THEN
        v_allowed := NEW.status IN ('driver_en_route', 'cancelled');
      WHEN 'driver_en_route' THEN
        v_allowed := NEW.status IN ('arrived_at_pickup', 'cancelled');
      WHEN 'arrived_at_pickup' THEN
        v_allowed := NEW.status IN ('in_progress', 'cancelled', 'no_show');
      WHEN 'in_progress' THEN
        v_allowed := NEW.status = 'completed';
      ELSE
        -- Terminal V2 states: completed, cancelled, no_show
        v_allowed := false;
    END CASE;
  ELSE
    -- Legacy state machine ('auto', 'manual_admin')
    CASE OLD.status
      WHEN 'requested' THEN
        v_allowed := NEW.status IN ('offering', 'accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin');
      WHEN 'offering' THEN
        v_allowed := NEW.status IN ('accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
      WHEN 'no_rider_available' THEN
        v_allowed := NEW.status IN ('offering', 'accepted', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
      WHEN 'accepted' THEN
        v_allowed := NEW.status IN ('arrived_at_pickup', 'offering', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
      WHEN 'arrived_at_pickup' THEN
        v_allowed := NEW.status IN ('in_progress', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
      WHEN 'in_progress' THEN
        v_allowed := NEW.status IN ('completed', 'cancelled_by_admin');
      ELSE
        -- Terminal legacy states: completed, cancelled_by_user, cancelled_by_rider, cancelled_by_admin, expired
        v_allowed := false;
    END CASE;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition booking status from % to % (%).',
      OLD.status,
      NEW.status,
      NEW.dispatch_mode
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'accepted' THEN
    NEW.accepted_at := COALESCE(NEW.accepted_at, now());
  ELSIF NEW.status = 'arrived_at_pickup' THEN
    NEW.arrived_at := COALESCE(NEW.arrived_at, now());
  ELSIF NEW.status = 'in_progress' THEN
    NEW.started_at := COALESCE(NEW.started_at, now());
  ELSIF NEW.status = 'completed' THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSIF NEW.status IN ('cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin', 'cancelled') THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Update `record_booking_status_event()` for V2 `cancelled` Actor Role
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_booking_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor_role text;
BEGIN
  IF COALESCE(current_setting('app.skip_booking_status_event', true), 'off') = 'on' THEN
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    v_actor_role := COALESCE(
      NULLIF(current_setting('app.booking_event_actor_role', true), ''),
      CASE
        WHEN NEW.status = 'cancelled_by_user' THEN 'user'
        WHEN NEW.status = 'cancelled_by_rider' THEN 'rider'
        WHEN NEW.status = 'cancelled_by_admin' THEN 'admin'
        WHEN NEW.status = 'cancelled' THEN COALESCE(NEW.cancelled_by_role, 'system')
        ELSE 'system'
      END
    );

    INSERT INTO public.booking_events (
      booking_id,
      request_id,
      response_id,
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      NEW.id,
      NEW.request_id,
      NEW.selected_response_id,
      'status_changed',
      OLD.status,
      NEW.status,
      auth.uid(),
      v_actor_role,
      jsonb_build_object('assigned_rider_id', NEW.assigned_rider_id)
    );
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Update Legacy/V2 Live-Ride Guards so V2 Transitions Cooperate Cleanly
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
  -- V2 overlaps are already enforced by booking_schedule_blocks GiST exclusions.
  IF NEW.occupied_range && v_live_window THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id <> NEW.booking_id
        AND b.dispatch_mode IN ('auto', 'manual_admin')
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
        AND b.dispatch_mode IN ('auto', 'manual_admin')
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
  -- V2 bookings are governed by booking_schedule_blocks GiST exclusions and V2 live guards.
  IF NEW.dispatch_mode = 'user_selected' THEN
    RETURN NEW;
  END IF;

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

-- ----------------------------------------------------------------------------
-- 7. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 17 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
