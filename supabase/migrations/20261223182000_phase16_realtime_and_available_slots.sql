-- ============================================================================
-- Phase 16, Migration 3 (Task 16.3): Owner/Driver Realtime Publication &
-- Authorized `get_available_slots` RPC
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Verify Strict RLS Isolation Before Enabling Realtime Publication
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_req_rls boolean;
  v_resp_rls boolean;
  v_req_policy_count integer;
  v_resp_policy_count integer;
BEGIN
  SELECT c.relrowsecurity
  INTO v_req_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'ambulance_requests';

  SELECT c.relrowsecurity
  INTO v_resp_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'driver_responses';

  IF COALESCE(v_req_rls, false) = false OR COALESCE(v_resp_rls, false) = false THEN
    RAISE EXCEPTION 'Cannot enable Realtime: RLS must be enabled on ambulance_requests (%) and driver_responses (%).',
      v_req_rls, v_resp_rls;
  END IF;

  SELECT count(*)::integer INTO v_req_policy_count
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'ambulance_requests' AND cmd = 'SELECT';

  SELECT count(*)::integer INTO v_resp_policy_count
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'driver_responses' AND cmd = 'SELECT';

  IF v_req_policy_count = 0 OR v_resp_policy_count = 0 THEN
    RAISE EXCEPTION 'Cannot enable Realtime: missing SELECT RLS policies on ambulance_requests or driver_responses.';
  END IF;
END $$;

-- Add `ambulance_requests` and `driver_responses` to `supabase_realtime`
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['ambulance_requests', 'driver_responses'] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Private Helper: Format Timestamptz as ISO-8601 with Timezone Offset
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.format_ts_in_timezone(
  p_ts timestamptz,
  p_tz text DEFAULT 'Asia/Kolkata'
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, extensions, pg_temp
AS $$
  SELECT
    to_char(p_ts AT TIME ZONE p_tz, 'YYYY-MM-DD"T"HH24:MI:SS')
    || CASE
         WHEN EXTRACT(EPOCH FROM ((p_ts AT TIME ZONE p_tz) - (p_ts AT TIME ZONE 'UTC')))::integer >= 0 THEN '+'
         ELSE '-'
       END
    || lpad((abs(EXTRACT(EPOCH FROM ((p_ts AT TIME ZONE p_tz) - (p_ts AT TIME ZONE 'UTC')))::integer) / 3600)::text, 2, '0')
    || ':'
    || lpad(((abs(EXTRACT(EPOCH FROM ((p_ts AT TIME ZONE p_tz) - (p_ts AT TIME ZONE 'UTC')))::integer) % 3600) / 60)::text, 2, '0');
$$;

REVOKE ALL ON FUNCTION private.format_ts_in_timezone(timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.format_ts_in_timezone(timestamptz, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.get_available_slots(p_response_id, p_from_date, p_to_date, p_booking_id)
--    Strictly authorized for the request owner (or owning confirmed booking in
--    Phase 17 rescheduling). Returns IST-formatted `{ start_at, expected_end_at }`
--    within the rolling horizon without leaking private leave reasons or rules.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_available_slots(
  p_response_id uuid,
  p_from_date date DEFAULT NULL,
  p_to_date date DEFAULT NULL,
  p_booking_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_user_id uuid;
  v_now timestamptz := now();
  v_resp public.driver_responses%ROWTYPE;
  v_req public.ambulance_requests%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_booking_json jsonb;
  v_settings public.service_settings%ROWTYPE;
  v_require_opt_in boolean := true;
  v_has_approved_vehicle boolean := false;
  v_slots jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_user_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_response_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Response ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_from_date IS NOT NULL AND p_to_date IS NOT NULL AND p_from_date > p_to_date THEN
    RAISE EXCEPTION '[INVALID_SCHEDULE] from_date must be less than or equal to to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = p_response_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver response not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_resp.request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Parent ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_service_role AND v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the request owner can inspect available slots for this response.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_booking_id IS NULL THEN
    IF v_req.status = 'expired'
       OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
    THEN
      RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request has expired.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_req.status IN ('confirmed', 'cancelled', 'no_drivers_available') THEN
      RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
        USING ERRCODE = 'P0001';
    END IF;

    IF v_req.status <> 'collecting' THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request is not collecting responses (%).', v_req.status
        USING ERRCODE = 'P0001';
    END IF;

    IF v_resp.status <> 'accepted' THEN
      RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver response is not available for slot selection (%).', v_resp.status
        USING ERRCODE = 'P0001';
    END IF;

    v_require_opt_in := true;
  ELSE
    SELECT *
    INTO v_booking
    FROM public.bookings b
    WHERE b.id = p_booking_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_is_service_role AND v_booking.user_id <> v_user_id THEN
      RAISE EXCEPTION '[FORBIDDEN] You do not own this booking.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_booking.status::text <> 'confirmed' THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Only confirmed bookings can query reschedule slots (%).', v_booking.status
        USING ERRCODE = 'P0001';
    END IF;

    v_booking_json := to_jsonb(v_booking);
    IF (v_booking_json ->> 'request_id')::uuid IS DISTINCT FROM v_req.id
       OR (v_booking_json ->> 'selected_response_id')::uuid IS DISTINCT FROM v_resp.id
       OR v_booking.assigned_rider_id IS DISTINCT FROM v_resp.rider_id
    THEN
      RAISE EXCEPTION '[FORBIDDEN] Response does not match the specified booking.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_resp.status <> 'selected' THEN
      RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Reschedule requires the selected response.'
        USING ERRCODE = 'P0001';
    END IF;

    v_require_opt_in := false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.ambulances a
    WHERE a.id = v_resp.ambulance_id
      AND a.rider_id = v_resp.rider_id
      AND a.is_primary = true
      AND a.review_status = 'approved'
  ) INTO v_has_approved_vehicle;

  IF NOT v_has_approved_vehicle
     OR NOT public.is_driver_v2_profile_eligible(v_resp.rider_id, v_require_opt_in)
  THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver or vehicle is no longer eligible.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'start_at', private.format_ts_in_timezone(s.start_at, v_settings.calendar_timezone),
        'expected_end_at', private.format_ts_in_timezone(s.expected_end_at, v_settings.calendar_timezone)
      )
      ORDER BY s.start_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_slots
  FROM private.compute_driver_available_slots(
    v_resp.rider_id,
    v_req.distance_metres,
    p_from_date,
    p_to_date,
    p_booking_id,
    v_now
  ) AS s;

  RETURN jsonb_build_object(
    'response_id', v_resp.id,
    'request_id', v_req.id,
    'timezone', v_settings.calendar_timezone,
    'horizon_days', v_settings.calendar_horizon_days,
    'distance_metres', v_req.distance_metres,
    'slots', v_slots
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_available_slots(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_slots(uuid, date, date, uuid) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 16 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
