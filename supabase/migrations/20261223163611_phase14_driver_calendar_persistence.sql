-- ============================================================================
-- Phase 14, Migration 1 (Task 14.1): Driver Calendar Persistence, Weekly Rules,
-- Availability Exceptions & Optimistic Schedule Revisions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Add Protected `schedule_revision` Column to `public.riders`
-- ----------------------------------------------------------------------------
ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS schedule_revision integer NOT NULL DEFAULT 1
    CHECK (schedule_revision >= 1);

CREATE OR REPLACE FUNCTION public.guard_rider_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );

  IF current_setting('app.bypass_column_guard', true) = 'on'
     OR current_user = 'service_role'
     OR v_jwt_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role IS NULL)
  THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.unpaid_cash_rides_count IS DISTINCT FROM OLD.unpaid_cash_rides_count
     OR NEW.commission_due_paise IS DISTINCT FROM OLD.commission_due_paise
     OR NEW.online_earnings_payable_paise IS DISTINCT FROM OLD.online_earnings_payable_paise
     OR NEW.is_dues_blocked IS DISTINCT FROM OLD.is_dues_blocked
     OR NEW.last_commission_settled_at IS DISTINCT FROM OLD.last_commission_settled_at
     OR NEW.requests_enabled IS DISTINCT FROM OLD.requests_enabled
     OR NEW.rate_paise_per_km IS DISTINCT FROM OLD.rate_paise_per_km
     OR NEW.approved_portrait_id IS DISTINCT FROM OLD.approved_portrait_id
     OR NEW.schedule_revision IS DISTINCT FROM OLD.schedule_revision
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider governance, portrait, rate, schedule, and commission columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_session_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_has_rider boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] User profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  LIMIT 1;

  v_has_rider := FOUND;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'phone', v_profile.phone,
      'avatar_url', v_profile.avatar_url,
      'role', v_profile.role,
      'account_status', v_profile.account_status,
      'status_reason', v_profile.status_reason,
      'blood_alert_opt_in', v_profile.blood_alert_opt_in,
      'created_at', v_profile.created_at,
      'updated_at', v_profile.updated_at
    ),
    'account_status', v_profile.account_status,
    'role', v_profile.role,
    'rider', CASE
      WHEN v_has_rider THEN jsonb_build_object(
        'id', v_rider.id,
        'approval_status', v_rider.approval_status,
        'is_online', v_rider.is_online,
        'requests_enabled', v_rider.requests_enabled,
        'rate_paise_per_km', v_rider.rate_paise_per_km,
        'approved_portrait_id', v_rider.approved_portrait_id,
        'schedule_revision', v_rider.schedule_revision,
        'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
        'commission_due_paise', v_rider.commission_due_paise,
        'online_earnings_payable_paise', v_rider.online_earnings_payable_paise,
        'is_dues_blocked', v_rider.is_dues_blocked,
        'last_commission_settled_at', v_rider.last_commission_settled_at,
        'vehicle_number', v_rider.vehicle_number,
        'vehicle_type', v_rider.vehicle_type
      )
      ELSE NULL
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_session_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_session_context() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Weekly Availability Rules (`public.driver_availability_rules`)
--    weekday: 0 = Sunday .. 6 = Saturday (matching PostgreSQL EXTRACT(DOW))
--    start_minute: local minutes from 00:00 [0, 1439]
--    end_minute: local minutes from weekday 00:00 (start_minute, 2880],
--                supporting overnight rules (e.g. 22:00..06:00 -> 1320..1800)
--                with positive duration <= 1440 minutes (24 hours).
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_availability_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute integer NOT NULL CHECK (start_minute >= 0 AND start_minute < 1440),
  end_minute integer NOT NULL CHECK (
    end_minute > start_minute
    AND end_minute <= 2880
    AND (end_minute - start_minute) <= 1440
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_driver_availability_rules_rider_weekday
  ON public.driver_availability_rules (rider_id, weekday, start_minute);

CREATE TRIGGER trg_driver_availability_rules_set_updated_at
  BEFORE UPDATE ON public.driver_availability_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.driver_availability_rules ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_availability_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_availability_rules TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_availability_rules TO service_role;

CREATE POLICY driver_availability_rules_select_own_or_admin
  ON public.driver_availability_rules
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 3. Availability Exceptions / Leave (`public.driver_availability_exceptions`)
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_availability_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE CASCADE,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(trim(reason)) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_driver_availability_exceptions_range CHECK (end_at > start_at)
);

CREATE INDEX idx_driver_availability_exceptions_rider_time
  ON public.driver_availability_exceptions (rider_id, start_at, end_at);

CREATE TRIGGER trg_driver_availability_exceptions_set_updated_at
  BEFORE UPDATE ON public.driver_availability_exceptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.driver_availability_exceptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_availability_exceptions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_availability_exceptions TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_availability_exceptions TO service_role;

CREATE POLICY driver_availability_exceptions_select_own_or_admin
  ON public.driver_availability_exceptions
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 4. RPC: public.set_driver_schedule(p_weekly_windows jsonb, p_revision integer)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_driver_schedule(
  p_weekly_windows jsonb,
  p_revision integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_item record;
  v_unknown_keys text[];
  v_wd_num numeric;
  v_sm_num numeric;
  v_em_num numeric;
  v_weekday smallint;
  v_start_min integer;
  v_end_min integer;
  v_windows jsonb := '[]'::jsonb;
  v_seg_s integer;
  v_seg_e integer;
  v_segments int4range[] := ARRAY[]::int4range[];
  v_seg_owners integer[] := ARRAY[]::integer[];
  v_idx integer;
  v_jdx integer;
  v_tz text := 'Asia/Kolkata';
  v_min_block_start timestamptz;
  v_max_block_end timestamptz;
  v_candidate_mr tstzmultirange := '{}'::tstzmultirange;
  v_exc_mr tstzmultirange := '{}'::tstzmultirange;
  v_effective_mr tstzmultirange := '{}'::tstzmultirange;
  v_conflict_ids uuid[] := ARRAY[]::uuid[];
  v_new_revision integer;
  v_rules_json jsonb := '[]'::jsonb;
  v_settings_json jsonb;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.auth_is_active_user() THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_revision IS NULL OR p_revision < 1 THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Schedule revision must be a positive integer.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_weekly_windows IS NULL OR jsonb_typeof(p_weekly_windows) <> 'array' THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] weekly_windows must be a JSON array.'
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_array_length(p_weekly_windows) > 100 THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Cannot specify more than 100 weekly availability windows.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Validate and normalize every weekly window before locking/mutating.
  FOR v_item IN
    SELECT value, ordinality::integer AS ord
    FROM jsonb_array_elements(p_weekly_windows) WITH ORDINALITY
  LOOP
    IF jsonb_typeof(v_item.value) <> 'object' THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] Each weekly availability window must be a JSON object.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT array_agg(k ORDER BY k)
    INTO v_unknown_keys
    FROM jsonb_object_keys(v_item.value) AS k
    WHERE k NOT IN ('weekday', 'start_minute', 'end_minute');

    IF v_unknown_keys IS NOT NULL AND array_length(v_unknown_keys, 1) > 0 THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] Unknown weekly window field(s): %.', array_to_string(v_unknown_keys, ', ')
        USING ERRCODE = 'P0001';
    END IF;

    IF jsonb_typeof(v_item.value -> 'weekday') <> 'number'
       OR jsonb_typeof(v_item.value -> 'start_minute') <> 'number'
       OR jsonb_typeof(v_item.value -> 'end_minute') <> 'number'
    THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] weekday, start_minute, and end_minute must be integers.'
        USING ERRCODE = 'P0001';
    END IF;

    v_wd_num := (v_item.value ->> 'weekday')::numeric;
    v_sm_num := (v_item.value ->> 'start_minute')::numeric;
    v_em_num := (v_item.value ->> 'end_minute')::numeric;

    IF v_wd_num <> trunc(v_wd_num)
       OR v_sm_num <> trunc(v_sm_num)
       OR v_em_num <> trunc(v_em_num)
    THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] weekday, start_minute, and end_minute must be whole integers.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_wd_num < 0 OR v_wd_num > 6 THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] weekday must be between 0 (Sunday) and 6 (Saturday).'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_sm_num < 0 OR v_sm_num >= 1440 THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] start_minute must be between 0 and 1439.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_em_num <= v_sm_num OR v_em_num > 2880 OR (v_em_num - v_sm_num) > 1440 THEN
      RAISE EXCEPTION '[INVALID_SCHEDULE] end_minute must be greater than start_minute, at most 2880, and duration at most 1440 minutes.'
        USING ERRCODE = 'P0001';
    END IF;

    v_weekday := v_wd_num::smallint;
    v_start_min := v_sm_num::integer;
    v_end_min := v_em_num::integer;

    v_windows := v_windows || jsonb_build_object(
      'weekday', v_weekday,
      'start_minute', v_start_min,
      'end_minute', v_end_min
    );

    -- Map onto circular 7-day timeline [0, 10080) to reject overlaps while permitting adjacent windows.
    v_seg_s := v_weekday * 1440 + v_start_min;
    v_seg_e := v_weekday * 1440 + v_end_min;

    IF v_seg_e <= 10080 THEN
      v_segments := array_append(v_segments, int4range(v_seg_s, v_seg_e, '[)'));
      v_seg_owners := array_append(v_seg_owners, v_item.ord);
    ELSE
      v_segments := array_append(v_segments, int4range(v_seg_s, 10080, '[)'));
      v_seg_owners := array_append(v_seg_owners, v_item.ord);
      v_segments := array_append(v_segments, int4range(0, v_seg_e - 10080, '[)'));
      v_seg_owners := array_append(v_seg_owners, v_item.ord);
    END IF;
  END LOOP;

  IF COALESCE(array_length(v_segments, 1), 0) > 1 THEN
    FOR v_idx IN 1..(array_length(v_segments, 1) - 1) LOOP
      FOR v_jdx IN (v_idx + 1)..array_length(v_segments, 1) LOOP
        IF v_seg_owners[v_idx] <> v_seg_owners[v_jdx]
           AND (v_segments[v_idx] && v_segments[v_jdx])
        THEN
          RAISE EXCEPTION '[INVALID_SCHEDULE] Weekly availability windows cannot overlap.'
            USING ERRCODE = 'P0001';
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  -- Lock owned rider record (or allocate pending draft identity at initial revision 1).
  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_revision <> 1 THEN
      RAISE EXCEPTION '[STALE_REVISION] Schedule revision mismatch (expected 1 for new driver draft, got %).', p_revision
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('app.bypass_column_guard', 'on', true);

    INSERT INTO public.riders (
      user_id,
      approval_status,
      is_online,
      requests_enabled,
      schedule_revision
    )
    VALUES (
      v_user_id,
      'pending',
      false,
      false,
      1
    )
    ON CONFLICT (user_id) DO NOTHING;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_user_id
    FOR UPDATE;
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot update availability schedules.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.schedule_revision <> p_revision THEN
    RAISE EXCEPTION '[STALE_REVISION] Schedule was modified concurrently (expected revision %, got %).', v_rider.schedule_revision, p_revision
      USING ERRCODE = 'P0001';
  END IF;

  SELECT to_jsonb(s)
  INTO v_settings_json
  FROM public.service_settings s
  WHERE s.id = 1;

  v_tz := COALESCE(NULLIF(v_settings_json ->> 'calendar_timezone', ''), 'Asia/Kolkata');

  -- Reject schedule edits that remove time committed to active/future unreleased booking blocks.
  IF to_regclass('public.booking_schedule_blocks') IS NOT NULL THEN
    EXECUTE $q$
      SELECT min(lower(occupied_range)), max(upper(occupied_range))
      FROM (
        SELECT occupied_range
        FROM public.booking_schedule_blocks
        WHERE rider_id = $1
          AND released_at IS NULL
          AND upper(occupied_range) > now()
        FOR UPDATE
      ) locked_blocks
    $q$
    INTO v_min_block_start, v_max_block_end
    USING v_rider.id;

    IF v_min_block_start IS NOT NULL AND v_max_block_end IS NOT NULL THEN
      WITH expanded_days AS (
        SELECT generate_series(
          ((v_min_block_start AT TIME ZONE v_tz)::date - 1),
          ((v_max_block_end AT TIME ZONE v_tz)::date + 1),
          interval '1 day'
        )::date AS d
      ),
      parsed_rules AS (
        SELECT
          (elem ->> 'weekday')::smallint AS weekday,
          (elem ->> 'start_minute')::integer AS start_minute,
          (elem ->> 'end_minute')::integer AS end_minute
        FROM jsonb_array_elements(v_windows) AS elem
      ),
      expanded_ranges AS (
        SELECT
          tstzrange(
            (ed.d::timestamp + make_interval(mins => pr.start_minute)) AT TIME ZONE v_tz,
            (ed.d::timestamp + make_interval(mins => LEAST(pr.end_minute, 1440))) AT TIME ZONE v_tz,
            '[)'
          ) AS r
        FROM expanded_days ed
        JOIN parsed_rules pr ON pr.weekday = EXTRACT(DOW FROM ed.d)::smallint
        UNION ALL
        SELECT
          tstzrange(
            ((ed.d + 1)::timestamp) AT TIME ZONE v_tz,
            ((ed.d + 1)::timestamp + make_interval(mins => pr.end_minute - 1440)) AT TIME ZONE v_tz,
            '[)'
          ) AS r
        FROM expanded_days ed
        JOIN parsed_rules pr ON pr.weekday = EXTRACT(DOW FROM ed.d)::smallint
        WHERE pr.end_minute > 1440
      )
      SELECT COALESCE(range_agg(r), '{}'::tstzmultirange)
      INTO v_candidate_mr
      FROM expanded_ranges;

      SELECT COALESCE(range_agg(tstzrange(dae.start_at, dae.end_at, '[)')), '{}'::tstzmultirange)
      INTO v_exc_mr
      FROM public.driver_availability_exceptions dae
      WHERE dae.rider_id = v_rider.id
        AND tstzrange(dae.start_at, dae.end_at, '[)') && tstzrange(v_min_block_start, v_max_block_end, '[)');

      v_effective_mr := COALESCE(v_candidate_mr, '{}'::tstzmultirange) - COALESCE(v_exc_mr, '{}'::tstzmultirange);

      EXECUTE $q$
        SELECT COALESCE(
          array_agg(bsb.booking_id ORDER BY lower(bsb.occupied_range) ASC, bsb.booking_id ASC),
          ARRAY[]::uuid[]
        )
        FROM public.booking_schedule_blocks bsb
        WHERE bsb.rider_id = $1
          AND bsb.released_at IS NULL
          AND upper(bsb.occupied_range) > now()
          AND NOT (bsb.occupied_range <@ $2)
      $q$
      INTO v_conflict_ids
      USING v_rider.id, v_effective_mr;

      IF COALESCE(array_length(v_conflict_ids, 1), 0) > 0 THEN
        RAISE EXCEPTION '[SCHEDULE_CONFLICT] Cannot update schedule because committed bookings would lose availability (%).',
          array_to_string(v_conflict_ids, ', ')
          USING ERRCODE = 'P0001',
            DETAIL = jsonb_build_object('conflicting_booking_ids', v_conflict_ids)::text;
      END IF;
    END IF;
  END IF;

  DELETE FROM public.driver_availability_rules
  WHERE rider_id = v_rider.id;

  IF jsonb_array_length(v_windows) > 0 THEN
    INSERT INTO public.driver_availability_rules (
      rider_id,
      weekday,
      start_minute,
      end_minute
    )
    SELECT
      v_rider.id,
      (elem ->> 'weekday')::smallint,
      (elem ->> 'start_minute')::integer,
      (elem ->> 'end_minute')::integer
    FROM jsonb_array_elements(v_windows) AS elem;
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    schedule_revision = schedule_revision + 1,
    requests_enabled = CASE
      WHEN jsonb_array_length(v_windows) = 0 THEN false
      ELSE requests_enabled
    END
  WHERE id = v_rider.id
  RETURNING schedule_revision INTO v_new_revision;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', dar.id,
        'weekday', dar.weekday,
        'start_minute', dar.start_minute,
        'end_minute', dar.end_minute,
        'created_at', dar.created_at,
        'updated_at', dar.updated_at
      )
      ORDER BY dar.weekday ASC, dar.start_minute ASC, dar.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_rules_json
  FROM public.driver_availability_rules dar
  WHERE dar.rider_id = v_rider.id;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'schedule_revision', v_new_revision,
    'timezone', v_tz,
    'rules', v_rules_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_driver_schedule(jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_driver_schedule(jsonb, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.block_driver_availability(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.block_driver_availability(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_revision integer,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_clean_reason text;
  v_block_range tstzrange;
  v_conflict_ids uuid[] := ARRAY[]::uuid[];
  v_exception public.driver_availability_exceptions%ROWTYPE;
  v_new_revision integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.auth_is_active_user() THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_revision IS NULL OR p_revision < 1 THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Schedule revision must be a positive integer.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_start_at IS NULL OR p_end_at IS NULL OR p_end_at <= p_start_at THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Exception end_at must be strictly after start_at.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Exception reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_revision <> 1 THEN
      RAISE EXCEPTION '[STALE_REVISION] Schedule revision mismatch (expected 1 for new driver draft, got %).', p_revision
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('app.bypass_column_guard', 'on', true);

    INSERT INTO public.riders (
      user_id,
      approval_status,
      is_online,
      requests_enabled,
      schedule_revision
    )
    VALUES (
      v_user_id,
      'pending',
      false,
      false,
      1
    )
    ON CONFLICT (user_id) DO NOTHING;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_user_id
    FOR UPDATE;
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot modify availability exceptions.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.schedule_revision <> p_revision THEN
    RAISE EXCEPTION '[STALE_REVISION] Schedule was modified concurrently (expected revision %, got %).', v_rider.schedule_revision, p_revision
      USING ERRCODE = 'P0001';
  END IF;

  v_block_range := tstzrange(p_start_at, p_end_at, '[)');

  IF to_regclass('public.booking_schedule_blocks') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(
        array_agg(booking_id ORDER BY lower(occupied_range) ASC, booking_id ASC),
        ARRAY[]::uuid[]
      )
      FROM (
        SELECT booking_id, occupied_range
        FROM public.booking_schedule_blocks
        WHERE rider_id = $1
          AND released_at IS NULL
          AND upper(occupied_range) > now()
          AND occupied_range && $2
        FOR UPDATE
      ) conflicts
    $q$
    INTO v_conflict_ids
    USING v_rider.id, v_block_range;

    IF COALESCE(array_length(v_conflict_ids, 1), 0) > 0 THEN
      RAISE EXCEPTION '[SCHEDULE_CONFLICT] Cannot block availability over committed bookings (%).',
        array_to_string(v_conflict_ids, ', ')
        USING ERRCODE = 'P0001',
          DETAIL = jsonb_build_object('conflicting_booking_ids', v_conflict_ids)::text;
    END IF;
  END IF;

  INSERT INTO public.driver_availability_exceptions (
    rider_id,
    start_at,
    end_at,
    reason
  )
  VALUES (
    v_rider.id,
    p_start_at,
    p_end_at,
    v_clean_reason
  )
  RETURNING * INTO v_exception;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET schedule_revision = schedule_revision + 1
  WHERE id = v_rider.id
  RETURNING schedule_revision INTO v_new_revision;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'schedule_revision', v_new_revision,
    'exception', to_jsonb(v_exception)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.block_driver_availability(timestamptz, timestamptz, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_driver_availability(timestamptz, timestamptz, integer, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.get_driver_calendar(p_from, p_to, p_rider_id DEFAULT NULL)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_driver_calendar(
  p_from timestamptz,
  p_to timestamptz,
  p_rider_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_caller_id uuid;
  v_is_admin boolean := false;
  v_rider public.riders%ROWTYPE;
  v_window tstzrange;
  v_settings_json jsonb;
  v_tz text := 'Asia/Kolkata';
  v_rules jsonb := '[]'::jsonb;
  v_exceptions jsonb := '[]'::jsonb;
  v_blocks jsonb := '[]'::jsonb;
  v_assignments jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_caller_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
    v_is_admin := public.auth_is_admin();
  END IF;

  IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] Calendar query requires valid timestamps with p_to > p_from.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_rider_id IS NULL THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID is required when called without a user session.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_caller_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[FORBIDDEN] Driver profile is required to view driver calendar.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = p_rider_id;

    IF NOT v_is_service_role AND NOT v_is_admin THEN
      IF NOT FOUND OR v_rider.user_id <> v_caller_id THEN
        RAISE EXCEPTION '[FORBIDDEN] You do not have permission to view another driver''s calendar.'
          USING ERRCODE = 'P0001';
      END IF;
    ELSIF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver not found.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT to_jsonb(s)
  INTO v_settings_json
  FROM public.service_settings s
  WHERE s.id = 1;

  v_tz := COALESCE(NULLIF(v_settings_json ->> 'calendar_timezone', ''), 'Asia/Kolkata');
  v_window := tstzrange(p_from, p_to, '[)');

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', dar.id,
        'weekday', dar.weekday,
        'start_minute', dar.start_minute,
        'end_minute', dar.end_minute,
        'created_at', dar.created_at,
        'updated_at', dar.updated_at
      )
      ORDER BY dar.weekday ASC, dar.start_minute ASC, dar.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_rules
  FROM public.driver_availability_rules dar
  WHERE dar.rider_id = v_rider.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', dae.id,
        'start_at', dae.start_at,
        'end_at', dae.end_at,
        'reason', dae.reason,
        'is_expired', (dae.end_at <= now()),
        'created_at', dae.created_at,
        'updated_at', dae.updated_at
      )
      ORDER BY dae.start_at ASC, dae.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_exceptions
  FROM public.driver_availability_exceptions dae
  WHERE dae.rider_id = v_rider.id
    AND tstzrange(dae.start_at, dae.end_at, '[)') && v_window;

  IF to_regclass('public.booking_schedule_blocks') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', bsb.id,
            'booking_id', bsb.booking_id,
            'ambulance_id', bsb.ambulance_id,
            'start_at', lower(bsb.occupied_range),
            'end_at', upper(bsb.occupied_range),
            'created_at', bsb.created_at
          )
          ORDER BY lower(bsb.occupied_range) ASC, bsb.id ASC
        ),
        '[]'::jsonb
      )
      FROM public.booking_schedule_blocks bsb
      WHERE bsb.rider_id = $1
        AND bsb.released_at IS NULL
        AND bsb.occupied_range && $2
    $q$
    INTO v_blocks
    USING v_rider.id, v_window;

    EXECUTE $q$
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'booking_id', b.id,
            'booking_code', b.booking_code,
            'status', b.status,
            'dispatch_mode', b.dispatch_mode,
            'ambulance_id', bsb.ambulance_id,
            'start_at', lower(bsb.occupied_range),
            'end_at', upper(bsb.occupied_range)
          )
          ORDER BY lower(bsb.occupied_range) ASC, b.id ASC
        ),
        '[]'::jsonb
      )
      FROM public.booking_schedule_blocks bsb
      JOIN public.bookings b ON b.id = bsb.booking_id
      WHERE bsb.rider_id = $1
        AND bsb.released_at IS NULL
        AND bsb.occupied_range && $2
    $q$
    INTO v_assignments
    USING v_rider.id, v_window;
  END IF;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'schedule_revision', v_rider.schedule_revision,
    'timezone', v_tz,
    'from', p_from,
    'to', p_to,
    'rules', v_rules,
    'exceptions', v_exceptions,
    'blocks', v_blocks,
    'upcoming_assignments', v_assignments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_driver_calendar(timestamptz, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_calendar(timestamptz, timestamptz, uuid) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 14 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
