-- ============================================================================
-- Phase 14, Migration 2 (Task 14.2): Configurable Scheduling Settings,
-- Private Slot Calculation, and Calendar-Aware V2 Driver Eligibility
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Add Internal Scheduling Controls to `public.service_settings`
--    (Keep internal scheduling parameters out of `public_service_settings`.)
-- ----------------------------------------------------------------------------
ALTER TABLE public.service_settings
  ADD COLUMN IF NOT EXISTS calendar_timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN IF NOT EXISTS calendar_horizon_days integer NOT NULL DEFAULT 30
    CHECK (calendar_horizon_days BETWEEN 1 AND 90),
  ADD COLUMN IF NOT EXISTS slot_grid_minutes integer NOT NULL DEFAULT 30
    CHECK (slot_grid_minutes BETWEEN 5 AND 120 AND (1440 % slot_grid_minutes) = 0),
  ADD COLUMN IF NOT EXISTS turnaround_minutes integer NOT NULL DEFAULT 30
    CHECK (turnaround_minutes BETWEEN 0 AND 240),
  ADD COLUMN IF NOT EXISTS planning_speed_kmh numeric(6,2) NOT NULL DEFAULT 40.00
    CHECK (planning_speed_kmh > 0 AND planning_speed_kmh <= 200),
  ADD COLUMN IF NOT EXISTS earliest_pickup_departure_minutes integer NOT NULL DEFAULT 60
    CHECK (earliest_pickup_departure_minutes BETWEEN 0 AND 360);

-- ----------------------------------------------------------------------------
-- 2. Extend `public.admin_update_service_settings(p_payload jsonb)`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_service_settings(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_actor_role text;
  v_allowed_keys text[] := ARRAY[
    'city_name',
    'service_radius_meters',
    'initial_matching_radius_meters',
    'max_matching_radius_meters',
    'offer_batch_size',
    'max_offer_waves',
    'offer_timeout_seconds',
    'location_stale_seconds',
    'idle_location_interval_seconds',
    'active_ride_location_interval_seconds',
    'emergency_phone',
    'commission_rate_bps',
    'max_unpaid_cash_rides',
    'per_km_rate_paise',
    'base_fare_paise',
    'minimum_fare_paise',
    'road_distance_multiplier',
    'donation_preset_amounts_paise',
    'ngo_80g_registration_number',
    'ngo_pan',
    'auto_broadcast_blood_requests',
    'intake_mode',
    'calendar_timezone',
    'calendar_horizon_days',
    'slot_grid_minutes',
    'turnaround_minutes',
    'planning_speed_kmh',
    'earliest_pickup_departure_minutes'
  ];
  v_unknown_keys text[];
  v_before public.service_settings%ROWTYPE;
  v_after public.service_settings%ROWTYPE;

  -- Parsed candidate values
  v_city_name text;
  v_service_radius_meters integer;
  v_initial_matching_radius_meters integer;
  v_max_matching_radius_meters integer;
  v_offer_batch_size smallint;
  v_max_offer_waves smallint;
  v_offer_timeout_seconds integer;
  v_location_stale_seconds integer;
  v_idle_location_interval_seconds integer;
  v_active_ride_location_interval_seconds integer;
  v_emergency_phone text;
  v_commission_rate_bps integer;
  v_max_unpaid_cash_rides smallint;
  v_per_km_rate_paise integer;
  v_base_fare_paise integer;
  v_minimum_fare_paise integer;
  v_road_distance_multiplier real;
  v_donation_preset_amounts_paise integer[];
  v_ngo_80g_registration_number text;
  v_ngo_pan text;
  v_auto_broadcast_blood_requests boolean;
  v_intake_mode public.intake_mode;
  v_calendar_timezone text;
  v_calendar_horizon_days integer;
  v_slot_grid_minutes integer;
  v_turnaround_minutes integer;
  v_planning_speed_kmh numeric(6,2);
  v_earliest_pickup_departure_minutes integer;

  -- Temp parse helpers
  v_elem jsonb;
  v_num numeric;
  v_int integer;
  v_tmp_text text;
  v_reblocked_count integer := 0;
  v_unblocked_count integer := 0;
  v_before_snapshot jsonb;
  v_after_snapshot jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
    v_actor_role := 'admin';
  ELSE
    v_actor_role := CASE WHEN v_actor_id IS NULL THEN 'service_role' ELSE 'admin' END;
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Payload must be a non-empty JSON object.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p_payload)) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] At least one service setting field must be provided.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg(k ORDER BY k)
  INTO v_unknown_keys
  FROM jsonb_object_keys(p_payload) AS k
  WHERE NOT (k = ANY (v_allowed_keys));

  IF v_unknown_keys IS NOT NULL AND array_length(v_unknown_keys, 1) > 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Unknown service setting key(s): %', array_to_string(v_unknown_keys, ', ')
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_before
  FROM public.service_settings
  WHERE id = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings row is not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_city_name := v_before.city_name;
  v_service_radius_meters := v_before.service_radius_meters;
  v_initial_matching_radius_meters := v_before.initial_matching_radius_meters;
  v_max_matching_radius_meters := v_before.max_matching_radius_meters;
  v_offer_batch_size := v_before.offer_batch_size;
  v_max_offer_waves := v_before.max_offer_waves;
  v_offer_timeout_seconds := v_before.offer_timeout_seconds;
  v_location_stale_seconds := v_before.location_stale_seconds;
  v_idle_location_interval_seconds := v_before.idle_location_interval_seconds;
  v_active_ride_location_interval_seconds := v_before.active_ride_location_interval_seconds;
  v_emergency_phone := v_before.emergency_phone;
  v_commission_rate_bps := v_before.commission_rate_bps;
  v_max_unpaid_cash_rides := v_before.max_unpaid_cash_rides;
  v_per_km_rate_paise := v_before.per_km_rate_paise;
  v_base_fare_paise := v_before.base_fare_paise;
  v_minimum_fare_paise := v_before.minimum_fare_paise;
  v_road_distance_multiplier := v_before.road_distance_multiplier;
  v_donation_preset_amounts_paise := v_before.donation_preset_amounts_paise;
  v_ngo_80g_registration_number := v_before.ngo_80g_registration_number;
  v_ngo_pan := v_before.ngo_pan;
  v_auto_broadcast_blood_requests := v_before.auto_broadcast_blood_requests;
  v_intake_mode := v_before.intake_mode;
  v_calendar_timezone := v_before.calendar_timezone;
  v_calendar_horizon_days := v_before.calendar_horizon_days;
  v_slot_grid_minutes := v_before.slot_grid_minutes;
  v_turnaround_minutes := v_before.turnaround_minutes;
  v_planning_speed_kmh := v_before.planning_speed_kmh;
  v_earliest_pickup_departure_minutes := v_before.earliest_pickup_departure_minutes;

  IF p_payload ? 'city_name' THEN
    IF jsonb_typeof(p_payload -> 'city_name') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] city_name must be a string.' USING ERRCODE = 'P0001';
    END IF;
    v_city_name := trim(p_payload ->> 'city_name');
    IF length(v_city_name) < 2 OR length(v_city_name) > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] city_name must be between 2 and 100 characters.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'service_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'service_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] service_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'service_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1000 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] service_radius_meters must be an integer between 1000 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_service_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'initial_matching_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'initial_matching_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'initial_matching_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 500 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters must be an integer between 500 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_initial_matching_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'max_matching_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'max_matching_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_matching_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 500 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters must be an integer between 500 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_max_matching_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'offer_batch_size' THEN
    IF jsonb_typeof(p_payload -> 'offer_batch_size') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_batch_size must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'offer_batch_size')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 20 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_batch_size must be an integer between 1 and 20.' USING ERRCODE = 'P0001';
    END IF;
    v_offer_batch_size := v_num::smallint;
  END IF;

  IF p_payload ? 'max_offer_waves' THEN
    IF jsonb_typeof(p_payload -> 'max_offer_waves') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_offer_waves must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_offer_waves')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 10 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_offer_waves must be an integer between 1 and 10.' USING ERRCODE = 'P0001';
    END IF;
    v_max_offer_waves := v_num::smallint;
  END IF;

  IF p_payload ? 'offer_timeout_seconds' THEN
    IF jsonb_typeof(p_payload -> 'offer_timeout_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_timeout_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'offer_timeout_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 15 OR v_num > 300 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_timeout_seconds must be an integer between 15 and 300.' USING ERRCODE = 'P0001';
    END IF;
    v_offer_timeout_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'location_stale_seconds' THEN
    IF jsonb_typeof(p_payload -> 'location_stale_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] location_stale_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'location_stale_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 20 OR v_num > 300 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] location_stale_seconds must be an integer between 20 and 300.' USING ERRCODE = 'P0001';
    END IF;
    v_location_stale_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'idle_location_interval_seconds' THEN
    IF jsonb_typeof(p_payload -> 'idle_location_interval_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] idle_location_interval_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'idle_location_interval_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 5 OR v_num > 120 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] idle_location_interval_seconds must be an integer between 5 and 120.' USING ERRCODE = 'P0001';
    END IF;
    v_idle_location_interval_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'active_ride_location_interval_seconds' THEN
    IF jsonb_typeof(p_payload -> 'active_ride_location_interval_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'active_ride_location_interval_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 3 OR v_num > 60 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds must be an integer between 3 and 60.' USING ERRCODE = 'P0001';
    END IF;
    v_active_ride_location_interval_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'emergency_phone' THEN
    IF jsonb_typeof(p_payload -> 'emergency_phone') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] emergency_phone must be an E.164 string.' USING ERRCODE = 'P0001';
    END IF;
    v_emergency_phone := trim(p_payload ->> 'emergency_phone');
    IF v_emergency_phone !~ '^\+[1-9]\d{7,14}$' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] emergency_phone must be in valid E.164 format.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'commission_rate_bps' THEN
    IF jsonb_typeof(p_payload -> 'commission_rate_bps') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] commission_rate_bps must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'commission_rate_bps')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 5000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] commission_rate_bps must be an integer between 0 and 5000.' USING ERRCODE = 'P0001';
    END IF;
    v_commission_rate_bps := v_num::integer;
  END IF;

  IF p_payload ? 'max_unpaid_cash_rides' THEN
    IF jsonb_typeof(p_payload -> 'max_unpaid_cash_rides') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_unpaid_cash_rides must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_unpaid_cash_rides')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_unpaid_cash_rides must be an integer between 1 and 100.' USING ERRCODE = 'P0001';
    END IF;
    v_max_unpaid_cash_rides := v_num::smallint;
  END IF;

  IF p_payload ? 'per_km_rate_paise' THEN
    IF jsonb_typeof(p_payload -> 'per_km_rate_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] per_km_rate_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'per_km_rate_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] per_km_rate_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_per_km_rate_paise := v_num::integer;
  END IF;

  IF p_payload ? 'base_fare_paise' THEN
    IF jsonb_typeof(p_payload -> 'base_fare_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] base_fare_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'base_fare_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] base_fare_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_base_fare_paise := v_num::integer;
  END IF;

  IF p_payload ? 'minimum_fare_paise' THEN
    IF jsonb_typeof(p_payload -> 'minimum_fare_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] minimum_fare_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'minimum_fare_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] minimum_fare_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_minimum_fare_paise := v_num::integer;
  END IF;

  IF p_payload ? 'road_distance_multiplier' THEN
    IF jsonb_typeof(p_payload -> 'road_distance_multiplier') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] road_distance_multiplier must be a number.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'road_distance_multiplier')::numeric;
    IF v_num < 1.0 OR v_num > 3.0 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] road_distance_multiplier must be between 1.0 and 3.0.' USING ERRCODE = 'P0001';
    END IF;
    v_road_distance_multiplier := v_num::real;
  END IF;

  IF p_payload ? 'donation_preset_amounts_paise' THEN
    IF jsonb_typeof(p_payload -> 'donation_preset_amounts_paise') <> 'array' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] donation_preset_amounts_paise must be a JSON array.' USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_array_length(p_payload -> 'donation_preset_amounts_paise') < 1
       OR jsonb_array_length(p_payload -> 'donation_preset_amounts_paise') > 10
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] donation_preset_amounts_paise must contain between 1 and 10 amounts.' USING ERRCODE = 'P0001';
    END IF;

    v_donation_preset_amounts_paise := ARRAY[]::integer[];
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_payload -> 'donation_preset_amounts_paise') LOOP
      IF jsonb_typeof(v_elem) <> 'number' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Every preset donation amount must be an integer.' USING ERRCODE = 'P0001';
      END IF;
      v_num := (v_elem #>> '{}')::numeric;
      IF v_num <> trunc(v_num) OR v_num < 100 OR v_num > 100000000 THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Each preset donation amount must be an integer between 100 and 100000000 paise.' USING ERRCODE = 'P0001';
      END IF;
      v_int := v_num::integer;
      v_donation_preset_amounts_paise := array_append(v_donation_preset_amounts_paise, v_int);
    END LOOP;
  END IF;

  IF p_payload ? 'ngo_80g_registration_number' THEN
    IF jsonb_typeof(p_payload -> 'ngo_80g_registration_number') = 'null' THEN
      v_ngo_80g_registration_number := NULL;
    ELSIF jsonb_typeof(p_payload -> 'ngo_80g_registration_number') = 'string' THEN
      v_tmp_text := NULLIF(trim(p_payload ->> 'ngo_80g_registration_number'), '');
      IF v_tmp_text IS NOT NULL AND length(v_tmp_text) > 100 THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] ngo_80g_registration_number must be 100 characters or fewer.' USING ERRCODE = 'P0001';
      END IF;
      v_ngo_80g_registration_number := v_tmp_text;
    ELSE
      RAISE EXCEPTION '[VALIDATION_ERROR] ngo_80g_registration_number must be a string or null.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'ngo_pan' THEN
    IF jsonb_typeof(p_payload -> 'ngo_pan') = 'null' THEN
      v_ngo_pan := NULL;
    ELSIF jsonb_typeof(p_payload -> 'ngo_pan') = 'string' THEN
      v_tmp_text := NULLIF(upper(trim(p_payload ->> 'ngo_pan')), '');
      IF v_tmp_text IS NOT NULL AND v_tmp_text !~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] ngo_pan must be a valid 10-character Indian PAN.' USING ERRCODE = 'P0001';
      END IF;
      v_ngo_pan := v_tmp_text;
    ELSE
      RAISE EXCEPTION '[VALIDATION_ERROR] ngo_pan must be a string or null.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'auto_broadcast_blood_requests' THEN
    IF jsonb_typeof(p_payload -> 'auto_broadcast_blood_requests') <> 'boolean' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] auto_broadcast_blood_requests must be a boolean.' USING ERRCODE = 'P0001';
    END IF;
    v_auto_broadcast_blood_requests := (p_payload ->> 'auto_broadcast_blood_requests')::boolean;
  END IF;

  IF p_payload ? 'intake_mode' THEN
    IF jsonb_typeof(p_payload -> 'intake_mode') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] intake_mode must be a string (legacy, paused, or v2).' USING ERRCODE = 'P0001';
    END IF;
    v_tmp_text := trim(p_payload ->> 'intake_mode');
    IF v_tmp_text NOT IN ('legacy', 'paused', 'v2') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] intake_mode must be one of legacy, paused, or v2.' USING ERRCODE = 'P0001';
    END IF;
    v_intake_mode := v_tmp_text::public.intake_mode;
  END IF;

  IF p_payload ? 'calendar_timezone' THEN
    IF jsonb_typeof(p_payload -> 'calendar_timezone') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] calendar_timezone must be an IANA timezone string.' USING ERRCODE = 'P0001';
    END IF;
    v_calendar_timezone := trim(p_payload ->> 'calendar_timezone');
    IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_calendar_timezone) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] calendar_timezone must be a valid PostgreSQL timezone name.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'calendar_horizon_days' THEN
    IF jsonb_typeof(p_payload -> 'calendar_horizon_days') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] calendar_horizon_days must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'calendar_horizon_days')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 90 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] calendar_horizon_days must be an integer between 1 and 90.' USING ERRCODE = 'P0001';
    END IF;
    v_calendar_horizon_days := v_num::integer;
  END IF;

  IF p_payload ? 'slot_grid_minutes' THEN
    IF jsonb_typeof(p_payload -> 'slot_grid_minutes') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] slot_grid_minutes must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'slot_grid_minutes')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 5 OR v_num > 120 OR (1440 % v_num::integer) <> 0 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] slot_grid_minutes must be an integer between 5 and 120 that divides 1440 evenly.' USING ERRCODE = 'P0001';
    END IF;
    v_slot_grid_minutes := v_num::integer;
  END IF;

  IF p_payload ? 'turnaround_minutes' THEN
    IF jsonb_typeof(p_payload -> 'turnaround_minutes') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] turnaround_minutes must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'turnaround_minutes')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 240 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] turnaround_minutes must be an integer between 0 and 240.' USING ERRCODE = 'P0001';
    END IF;
    v_turnaround_minutes := v_num::integer;
  END IF;

  IF p_payload ? 'planning_speed_kmh' THEN
    IF jsonb_typeof(p_payload -> 'planning_speed_kmh') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] planning_speed_kmh must be a positive number.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'planning_speed_kmh')::numeric;
    IF v_num <= 0 OR v_num > 200 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] planning_speed_kmh must be greater than 0 and at most 200.' USING ERRCODE = 'P0001';
    END IF;
    v_planning_speed_kmh := round(v_num, 2)::numeric(6,2);
  END IF;

  IF p_payload ? 'earliest_pickup_departure_minutes' THEN
    IF jsonb_typeof(p_payload -> 'earliest_pickup_departure_minutes') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] earliest_pickup_departure_minutes must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'earliest_pickup_departure_minutes')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 360 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] earliest_pickup_departure_minutes must be an integer between 0 and 360.' USING ERRCODE = 'P0001';
    END IF;
    v_earliest_pickup_departure_minutes := v_num::integer;
  END IF;

  -- Cross-field invariants checked against merged values
  IF v_initial_matching_radius_meters > v_max_matching_radius_meters THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters cannot exceed max_matching_radius_meters.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_max_matching_radius_meters > v_service_radius_meters THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters cannot exceed service_radius_meters.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_active_ride_location_interval_seconds > v_idle_location_interval_seconds THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds cannot exceed idle_location_interval_seconds.'
      USING ERRCODE = 'P0001';
  END IF;

  -- No-op check
  IF v_city_name IS NOT DISTINCT FROM v_before.city_name
     AND v_service_radius_meters IS NOT DISTINCT FROM v_before.service_radius_meters
     AND v_initial_matching_radius_meters IS NOT DISTINCT FROM v_before.initial_matching_radius_meters
     AND v_max_matching_radius_meters IS NOT DISTINCT FROM v_before.max_matching_radius_meters
     AND v_offer_batch_size IS NOT DISTINCT FROM v_before.offer_batch_size
     AND v_max_offer_waves IS NOT DISTINCT FROM v_before.max_offer_waves
     AND v_offer_timeout_seconds IS NOT DISTINCT FROM v_before.offer_timeout_seconds
     AND v_location_stale_seconds IS NOT DISTINCT FROM v_before.location_stale_seconds
     AND v_idle_location_interval_seconds IS NOT DISTINCT FROM v_before.idle_location_interval_seconds
     AND v_active_ride_location_interval_seconds IS NOT DISTINCT FROM v_before.active_ride_location_interval_seconds
     AND v_emergency_phone IS NOT DISTINCT FROM v_before.emergency_phone
     AND v_commission_rate_bps IS NOT DISTINCT FROM v_before.commission_rate_bps
     AND v_max_unpaid_cash_rides IS NOT DISTINCT FROM v_before.max_unpaid_cash_rides
     AND v_per_km_rate_paise IS NOT DISTINCT FROM v_before.per_km_rate_paise
     AND v_base_fare_paise IS NOT DISTINCT FROM v_before.base_fare_paise
     AND v_minimum_fare_paise IS NOT DISTINCT FROM v_before.minimum_fare_paise
     AND v_road_distance_multiplier IS NOT DISTINCT FROM v_before.road_distance_multiplier
     AND v_donation_preset_amounts_paise IS NOT DISTINCT FROM v_before.donation_preset_amounts_paise
     AND v_ngo_80g_registration_number IS NOT DISTINCT FROM v_before.ngo_80g_registration_number
     AND v_ngo_pan IS NOT DISTINCT FROM v_before.ngo_pan
     AND v_auto_broadcast_blood_requests IS NOT DISTINCT FROM v_before.auto_broadcast_blood_requests
     AND v_intake_mode IS NOT DISTINCT FROM v_before.intake_mode
     AND v_calendar_timezone IS NOT DISTINCT FROM v_before.calendar_timezone
     AND v_calendar_horizon_days IS NOT DISTINCT FROM v_before.calendar_horizon_days
     AND v_slot_grid_minutes IS NOT DISTINCT FROM v_before.slot_grid_minutes
     AND v_turnaround_minutes IS NOT DISTINCT FROM v_before.turnaround_minutes
     AND v_planning_speed_kmh IS NOT DISTINCT FROM v_before.planning_speed_kmh
     AND v_earliest_pickup_departure_minutes IS NOT DISTINCT FROM v_before.earliest_pickup_departure_minutes
  THEN
    RETURN jsonb_build_object(
      'settings', to_jsonb(v_before),
      'updated', false,
      'riders_reblocked_count', 0,
      'riders_unblocked_count', 0
    );
  END IF;

  UPDATE public.service_settings
  SET
    city_name = v_city_name,
    service_radius_meters = v_service_radius_meters,
    initial_matching_radius_meters = v_initial_matching_radius_meters,
    max_matching_radius_meters = v_max_matching_radius_meters,
    offer_batch_size = v_offer_batch_size,
    max_offer_waves = v_max_offer_waves,
    offer_timeout_seconds = v_offer_timeout_seconds,
    location_stale_seconds = v_location_stale_seconds,
    idle_location_interval_seconds = v_idle_location_interval_seconds,
    active_ride_location_interval_seconds = v_active_ride_location_interval_seconds,
    emergency_phone = v_emergency_phone,
    commission_rate_bps = v_commission_rate_bps,
    max_unpaid_cash_rides = v_max_unpaid_cash_rides,
    per_km_rate_paise = v_per_km_rate_paise,
    base_fare_paise = v_base_fare_paise,
    minimum_fare_paise = v_minimum_fare_paise,
    road_distance_multiplier = v_road_distance_multiplier,
    donation_preset_amounts_paise = v_donation_preset_amounts_paise,
    ngo_80g_registration_number = v_ngo_80g_registration_number,
    ngo_pan = v_ngo_pan,
    auto_broadcast_blood_requests = v_auto_broadcast_blood_requests,
    intake_mode = v_intake_mode,
    calendar_timezone = v_calendar_timezone,
    calendar_horizon_days = v_calendar_horizon_days,
    slot_grid_minutes = v_slot_grid_minutes,
    turnaround_minutes = v_turnaround_minutes,
    planning_speed_kmh = v_planning_speed_kmh,
    earliest_pickup_departure_minutes = v_earliest_pickup_departure_minutes,
    updated_by = v_actor_id,
    updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_after;

  IF v_after.max_unpaid_cash_rides IS DISTINCT FROM v_before.max_unpaid_cash_rides THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);

    WITH reblocked AS (
      UPDATE public.riders
      SET
        is_dues_blocked = true,
        is_online = false
      WHERE is_dues_blocked = false
        AND unpaid_cash_rides_count >= v_after.max_unpaid_cash_rides
        AND commission_due_paise > 0
      RETURNING id
    )
    SELECT count(*)::integer INTO v_reblocked_count FROM reblocked;

    WITH unblocked AS (
      UPDATE public.riders
      SET
        is_dues_blocked = false
      WHERE is_dues_blocked = true
        AND (
          unpaid_cash_rides_count < v_after.max_unpaid_cash_rides
          OR commission_due_paise = 0
        )
      RETURNING id
    )
    SELECT count(*)::integer INTO v_unblocked_count FROM unblocked;

    PERFORM set_config('app.bypass_column_guard', 'off', true);
  END IF;

  v_before_snapshot := jsonb_build_object(
    'city_name', v_before.city_name,
    'service_radius_meters', v_before.service_radius_meters,
    'initial_matching_radius_meters', v_before.initial_matching_radius_meters,
    'max_matching_radius_meters', v_before.max_matching_radius_meters,
    'offer_batch_size', v_before.offer_batch_size,
    'max_offer_waves', v_before.max_offer_waves,
    'offer_timeout_seconds', v_before.offer_timeout_seconds,
    'location_stale_seconds', v_before.location_stale_seconds,
    'idle_location_interval_seconds', v_before.idle_location_interval_seconds,
    'active_ride_location_interval_seconds', v_before.active_ride_location_interval_seconds,
    'emergency_phone', v_before.emergency_phone,
    'commission_rate_bps', v_before.commission_rate_bps,
    'max_unpaid_cash_rides', v_before.max_unpaid_cash_rides,
    'per_km_rate_paise', v_before.per_km_rate_paise,
    'base_fare_paise', v_before.base_fare_paise,
    'minimum_fare_paise', v_before.minimum_fare_paise,
    'road_distance_multiplier', v_before.road_distance_multiplier,
    'donation_preset_amounts_paise', v_before.donation_preset_amounts_paise,
    'ngo_80g_registration_number', v_before.ngo_80g_registration_number,
    'ngo_pan', v_before.ngo_pan,
    'auto_broadcast_blood_requests', v_before.auto_broadcast_blood_requests,
    'intake_mode', v_before.intake_mode,
    'calendar_timezone', v_before.calendar_timezone,
    'calendar_horizon_days', v_before.calendar_horizon_days,
    'slot_grid_minutes', v_before.slot_grid_minutes,
    'turnaround_minutes', v_before.turnaround_minutes,
    'planning_speed_kmh', v_before.planning_speed_kmh,
    'earliest_pickup_departure_minutes', v_before.earliest_pickup_departure_minutes
  );

  v_after_snapshot := jsonb_build_object(
    'city_name', v_after.city_name,
    'service_radius_meters', v_after.service_radius_meters,
    'initial_matching_radius_meters', v_after.initial_matching_radius_meters,
    'max_matching_radius_meters', v_after.max_matching_radius_meters,
    'offer_batch_size', v_after.offer_batch_size,
    'max_offer_waves', v_after.max_offer_waves,
    'offer_timeout_seconds', v_after.offer_timeout_seconds,
    'location_stale_seconds', v_after.location_stale_seconds,
    'idle_location_interval_seconds', v_after.idle_location_interval_seconds,
    'active_ride_location_interval_seconds', v_after.active_ride_location_interval_seconds,
    'emergency_phone', v_after.emergency_phone,
    'commission_rate_bps', v_after.commission_rate_bps,
    'max_unpaid_cash_rides', v_after.max_unpaid_cash_rides,
    'per_km_rate_paise', v_after.per_km_rate_paise,
    'base_fare_paise', v_after.base_fare_paise,
    'minimum_fare_paise', v_after.minimum_fare_paise,
    'road_distance_multiplier', v_after.road_distance_multiplier,
    'donation_preset_amounts_paise', v_after.donation_preset_amounts_paise,
    'ngo_80g_registration_number', v_after.ngo_80g_registration_number,
    'ngo_pan', v_after.ngo_pan,
    'auto_broadcast_blood_requests', v_after.auto_broadcast_blood_requests,
    'intake_mode', v_after.intake_mode,
    'calendar_timezone', v_after.calendar_timezone,
    'calendar_horizon_days', v_after.calendar_horizon_days,
    'slot_grid_minutes', v_after.slot_grid_minutes,
    'turnaround_minutes', v_after.turnaround_minutes,
    'planning_speed_kmh', v_after.planning_speed_kmh,
    'earliest_pickup_departure_minutes', v_after.earliest_pickup_departure_minutes,
    'riders_reblocked_count', v_reblocked_count,
    'riders_unblocked_count', v_unblocked_count
  );

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'service_settings.updated',
    p_entity_type := 'service_settings',
    p_entity_id := NULL,
    p_before_state := v_before_snapshot,
    p_after_state := v_after_snapshot,
    p_reason := 'Updated service settings via admin_update_service_settings'
  );

  RETURN jsonb_build_object(
    'settings', to_jsonb(v_after),
    'updated', true,
    'riders_reblocked_count', v_reblocked_count,
    'riders_unblocked_count', v_unblocked_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_service_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_service_settings(jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Private Schema for Internal Slot Calculation
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Shared Internal Helper: `private.compute_driver_free_multirange`
--    Expands weekly rules (splitting overnight at local midnight and merging
--    touching availability), then subtracts exceptions, unreleased schedule
--    blocks (rider & primary ambulance), active overruns, and ongoing live rides.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.compute_driver_free_multirange(
  p_rider_id uuid,
  p_expand_from_date date,
  p_expand_to_date date,
  p_timezone text,
  p_turnaround_min integer,
  p_exclude_booking_id uuid DEFAULT NULL,
  p_reference_time timestamptz DEFAULT now()
)
RETURNS tstzmultirange
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_avail_mr tstzmultirange := '{}'::tstzmultirange;
  v_exc_mr tstzmultirange := '{}'::tstzmultirange;
  v_blocks_mr tstzmultirange := '{}'::tstzmultirange;
  v_legacy_live_mr tstzmultirange := '{}'::tstzmultirange;
  v_primary_ambulance_id uuid;
  v_min_bound timestamptz;
  v_max_bound timestamptz;
BEGIN
  IF p_rider_id IS NULL OR p_expand_to_date < p_expand_from_date THEN
    RETURN '{}'::tstzmultirange;
  END IF;

  IF p_exclude_booking_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = p_exclude_booking_id
        AND b.assigned_rider_id = p_rider_id
    ) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Excluded booking does not belong to the specified driver.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  WITH expanded_days AS (
    SELECT generate_series(
      p_expand_from_date,
      p_expand_to_date,
      interval '1 day'
    )::date AS d
  ),
  expanded_ranges AS (
    SELECT
      tstzrange(
        (ed.d::timestamp + make_interval(mins => dar.start_minute)) AT TIME ZONE p_timezone,
        (ed.d::timestamp + make_interval(mins => LEAST(dar.end_minute, 1440))) AT TIME ZONE p_timezone,
        '[)'
      ) AS r
    FROM expanded_days ed
    JOIN public.driver_availability_rules dar
      ON dar.rider_id = p_rider_id
     AND dar.weekday = EXTRACT(DOW FROM ed.d)::smallint
    UNION ALL
    SELECT
      tstzrange(
        ((ed.d + 1)::timestamp) AT TIME ZONE p_timezone,
        ((ed.d + 1)::timestamp + make_interval(mins => dar.end_minute - 1440)) AT TIME ZONE p_timezone,
        '[)'
      ) AS r
    FROM expanded_days ed
    JOIN public.driver_availability_rules dar
      ON dar.rider_id = p_rider_id
     AND dar.weekday = EXTRACT(DOW FROM ed.d)::smallint
    WHERE dar.end_minute > 1440
  )
  SELECT COALESCE(range_agg(r), '{}'::tstzmultirange)
  INTO v_avail_mr
  FROM expanded_ranges;

  IF v_avail_mr = '{}'::tstzmultirange THEN
    RETURN '{}'::tstzmultirange;
  END IF;

  v_min_bound := lower(v_avail_mr);
  v_max_bound := upper(v_avail_mr);

  -- Subtract private leave / exception intervals
  SELECT COALESCE(range_agg(tstzrange(dae.start_at, dae.end_at, '[)')), '{}'::tstzmultirange)
  INTO v_exc_mr
  FROM public.driver_availability_exceptions dae
  WHERE dae.rider_id = p_rider_id
    AND tstzrange(dae.start_at, dae.end_at, '[)') && tstzrange(v_min_bound, v_max_bound, '[)');

  -- Look up current primary ambulance (for vehicle-level blocks)
  SELECT a.id
  INTO v_primary_ambulance_id
  FROM public.ambulances a
  WHERE a.rider_id = p_rider_id
    AND a.is_primary = true
  ORDER BY (a.review_status = 'approved') DESC, a.created_at DESC
  LIMIT 1;

  -- Subtract unreleased schedule blocks (both rider and primary vehicle) + known overruns/turnaround
  IF to_regclass('public.booking_schedule_blocks') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(
        range_agg(
          tstzrange(
            lower(bsb.occupied_range),
            CASE
              WHEN b.status::text IN ('driver_en_route', 'arrived_at_pickup', 'in_progress', 'accepted') THEN
                GREATEST(upper(bsb.occupied_range), $5 + make_interval(mins => $6))
              WHEN b.status::text = 'completed' AND b.completed_at IS NOT NULL THEN
                GREATEST(upper(bsb.occupied_range), b.completed_at + make_interval(mins => $6))
              ELSE
                upper(bsb.occupied_range)
            END,
            '[)'
          )
        ),
        '{}'::tstzmultirange
      )
      FROM public.booking_schedule_blocks bsb
      JOIN public.bookings b ON b.id = bsb.booking_id
      WHERE bsb.released_at IS NULL
        AND (bsb.rider_id = $1 OR ($2 IS NOT NULL AND bsb.ambulance_id = $2))
        AND ($3 IS NULL OR bsb.booking_id <> $3)
        AND (
          bsb.occupied_range && $4
          OR b.status::text IN ('driver_en_route', 'arrived_at_pickup', 'in_progress', 'accepted')
        )
    $q$
    INTO v_blocks_mr
    USING
      p_rider_id,
      v_primary_ambulance_id,
      p_exclude_booking_id,
      tstzrange(v_min_bound, v_max_bound, '[)'),
      p_reference_time,
      p_turnaround_min;
  END IF;

  -- Subtract ongoing legacy live rides that do not yet carry a booking_schedule_blocks row
  SELECT COALESCE(
    range_agg(
      tstzrange(
        LEAST(COALESCE(b.accepted_at, b.created_at), p_reference_time),
        GREATEST(COALESCE(b.started_at, b.arrived_at, b.accepted_at, b.created_at), p_reference_time)
          + make_interval(mins => p_turnaround_min),
        '[)'
      )
    ),
    '{}'::tstzmultirange
  )
  INTO v_legacy_live_mr
  FROM public.bookings b
  WHERE b.assigned_rider_id = p_rider_id
    AND b.status::text IN ('accepted', 'arrived_at_pickup', 'in_progress')
    AND (p_exclude_booking_id IS NULL OR b.id <> p_exclude_booking_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.booking_schedule_blocks bsb
      WHERE bsb.booking_id = b.id
        AND bsb.released_at IS NULL
    );

  RETURN v_avail_mr
    - COALESCE(v_exc_mr, '{}'::tstzmultirange)
    - COALESCE(v_blocks_mr, '{}'::tstzmultirange)
    - COALESCE(v_legacy_live_mr, '{}'::tstzmultirange);
END;
$$;

REVOKE ALL ON FUNCTION private.compute_driver_free_multirange(uuid, date, date, text, integer, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.compute_driver_free_multirange(uuid, date, date, text, integer, uuid, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Private Slot Calculation Function: `private.compute_driver_available_slots`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.compute_driver_available_slots(
  p_rider_id uuid,
  p_distance_metres integer,
  p_from_date date DEFAULT NULL,
  p_to_date date DEFAULT NULL,
  p_exclude_booking_id uuid DEFAULT NULL,
  p_reference_time timestamptz DEFAULT now()
)
RETURNS TABLE (
  start_at timestamptz,
  expected_end_at timestamptz,
  occupied_until timestamptz,
  duration_minutes integer,
  turnaround_minutes integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_settings public.service_settings%ROWTYPE;
  v_ref_time timestamptz;
  v_today_local date;
  v_horizon_end_date date;
  v_query_from date;
  v_query_to date;
  v_metres_per_min numeric;
  v_raw_duration_min integer;
  v_grid_intervals integer;
  v_duration_min integer;
  v_occupied_min integer;
  v_expand_to_date date;
  v_free_mr tstzmultirange;
  v_query_start_ts timestamptz;
  v_query_end_max_start_ts timestamptz;
  v_r tstzrange;
  v_win_start timestamptz;
  v_win_end timestamptz;
  v_adj_ts timestamptz;
  v_local_ts timestamp;
  v_secs numeric;
  v_step_secs numeric;
  v_snapped_mins integer;
  v_slot_start timestamptz;
BEGIN
  IF p_rider_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_distance_metres IS NULL OR p_distance_metres <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Route distance in metres must be a positive integer.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_from_date IS NOT NULL AND p_to_date IS NOT NULL AND p_from_date > p_to_date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] from_date must be less than or equal to to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_ref_time := COALESCE(p_reference_time, now());
  v_today_local := (v_ref_time AT TIME ZONE v_settings.calendar_timezone)::date;
  v_horizon_end_date := v_today_local + (v_settings.calendar_horizon_days - 1);

  v_query_from := GREATEST(COALESCE(p_from_date, v_today_local), v_today_local);
  v_query_to := LEAST(COALESCE(p_to_date, v_horizon_end_date), v_horizon_end_date);

  IF v_query_from > v_query_to THEN
    RETURN;
  END IF;

  v_metres_per_min := (v_settings.planning_speed_kmh * 1000.0) / 60.0;
  v_raw_duration_min := ceil(p_distance_metres::numeric / v_metres_per_min)::integer;
  v_grid_intervals := GREATEST(1, ceil(v_raw_duration_min::numeric / v_settings.slot_grid_minutes::numeric)::integer);
  v_duration_min := v_grid_intervals * v_settings.slot_grid_minutes;
  v_occupied_min := v_duration_min + v_settings.turnaround_minutes;

  v_expand_to_date := v_query_to + GREATEST(1, ceil(v_occupied_min::numeric / 1440.0)::integer);

  v_free_mr := private.compute_driver_free_multirange(
    p_rider_id,
    v_query_from - 1,
    v_expand_to_date,
    v_settings.calendar_timezone,
    v_settings.turnaround_minutes,
    p_exclude_booking_id,
    v_ref_time
  );

  IF v_free_mr = '{}'::tstzmultirange THEN
    RETURN;
  END IF;

  v_query_start_ts := (v_query_from::timestamp) AT TIME ZONE v_settings.calendar_timezone;
  v_query_end_max_start_ts := (v_query_to::timestamp + make_interval(mins => 1440 - v_settings.slot_grid_minutes)) AT TIME ZONE v_settings.calendar_timezone;
  v_step_secs := v_settings.slot_grid_minutes * 60;

  FOR v_r IN SELECT unnest(v_free_mr) ORDER BY 1 LOOP
    v_win_start := GREATEST(lower(v_r), v_query_start_ts, v_ref_time);
    v_win_end := LEAST(upper(v_r) - make_interval(mins => v_occupied_min), v_query_end_max_start_ts);

    IF v_win_end < v_win_start THEN
      CONTINUE;
    END IF;

    -- Strictly future starts only (start_at > v_ref_time)
    v_adj_ts := CASE
      WHEN v_win_start = v_ref_time THEN v_win_start + interval '1 microsecond'
      ELSE v_win_start
    END;

    v_local_ts := v_adj_ts AT TIME ZONE v_settings.calendar_timezone;
    v_secs := EXTRACT(EPOCH FROM (v_local_ts - date_trunc('day', v_local_ts)));
    v_snapped_mins := ceil(v_secs / v_step_secs)::integer * v_settings.slot_grid_minutes;
    v_slot_start := (date_trunc('day', v_local_ts) + make_interval(mins => v_snapped_mins)) AT TIME ZONE v_settings.calendar_timezone;

    WHILE v_slot_start <= v_win_end LOOP
      start_at := v_slot_start;
      expected_end_at := v_slot_start + make_interval(mins => v_duration_min);
      occupied_until := v_slot_start + make_interval(mins => v_occupied_min);
      duration_minutes := v_duration_min;
      turnaround_minutes := v_settings.turnaround_minutes;
      RETURN NEXT;

      v_slot_start := v_slot_start + make_interval(mins => v_settings.slot_grid_minutes);
    END LOOP;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.compute_driver_available_slots(uuid, integer, date, date, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.compute_driver_available_slots(uuid, integer, date, date, uuid, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Private Fast Predicate: `private.has_driver_available_slot`
--    Returns true iff >= 1 feasible grid-aligned start exists in the rolling
--    calendar horizon without materializing all slots.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.has_driver_available_slot(
  p_rider_id uuid,
  p_distance_metres integer,
  p_reference_time timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_settings public.service_settings%ROWTYPE;
  v_ref_time timestamptz;
  v_today_local date;
  v_horizon_end_date date;
  v_metres_per_min numeric;
  v_raw_duration_min integer;
  v_grid_intervals integer;
  v_duration_min integer;
  v_occupied_min integer;
  v_expand_to_date date;
  v_free_mr tstzmultirange;
  v_query_start_ts timestamptz;
  v_query_end_max_start_ts timestamptz;
  v_r tstzrange;
  v_win_start timestamptz;
  v_win_end timestamptz;
  v_adj_ts timestamptz;
  v_local_ts timestamp;
  v_secs numeric;
  v_step_secs numeric;
  v_snapped_mins integer;
  v_slot_start timestamptz;
BEGIN
  IF p_rider_id IS NULL OR p_distance_metres IS NULL OR p_distance_metres <= 0 THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_ref_time := COALESCE(p_reference_time, now());
  v_today_local := (v_ref_time AT TIME ZONE v_settings.calendar_timezone)::date;
  v_horizon_end_date := v_today_local + (v_settings.calendar_horizon_days - 1);

  v_metres_per_min := (v_settings.planning_speed_kmh * 1000.0) / 60.0;
  v_raw_duration_min := ceil(p_distance_metres::numeric / v_metres_per_min)::integer;
  v_grid_intervals := GREATEST(1, ceil(v_raw_duration_min::numeric / v_settings.slot_grid_minutes::numeric)::integer);
  v_duration_min := v_grid_intervals * v_settings.slot_grid_minutes;
  v_occupied_min := v_duration_min + v_settings.turnaround_minutes;
  v_expand_to_date := v_horizon_end_date + GREATEST(1, ceil(v_occupied_min::numeric / 1440.0)::integer);

  v_free_mr := private.compute_driver_free_multirange(
    p_rider_id,
    v_today_local - 1,
    v_expand_to_date,
    v_settings.calendar_timezone,
    v_settings.turnaround_minutes,
    NULL,
    v_ref_time
  );

  IF v_free_mr = '{}'::tstzmultirange THEN
    RETURN false;
  END IF;

  v_query_start_ts := (v_today_local::timestamp) AT TIME ZONE v_settings.calendar_timezone;
  v_query_end_max_start_ts := (v_horizon_end_date::timestamp + make_interval(mins => 1440 - v_settings.slot_grid_minutes)) AT TIME ZONE v_settings.calendar_timezone;
  v_step_secs := v_settings.slot_grid_minutes * 60;

  FOR v_r IN SELECT unnest(v_free_mr) ORDER BY 1 LOOP
    v_win_start := GREATEST(lower(v_r), v_query_start_ts, v_ref_time);
    v_win_end := LEAST(upper(v_r) - make_interval(mins => v_occupied_min), v_query_end_max_start_ts);

    IF v_win_end < v_win_start THEN
      CONTINUE;
    END IF;

    v_adj_ts := CASE
      WHEN v_win_start = v_ref_time THEN v_win_start + interval '1 microsecond'
      ELSE v_win_start
    END;

    v_local_ts := v_adj_ts AT TIME ZONE v_settings.calendar_timezone;
    v_secs := EXTRACT(EPOCH FROM (v_local_ts - date_trunc('day', v_local_ts)));
    v_snapped_mins := ceil(v_secs / v_step_secs)::integer * v_settings.slot_grid_minutes;
    v_slot_start := (date_trunc('day', v_local_ts) + make_interval(mins => v_snapped_mins)) AT TIME ZONE v_settings.calendar_timezone;

    IF v_slot_start <= v_win_end THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION private.has_driver_available_slot(uuid, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.has_driver_available_slot(uuid, integer, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. Remove `calendar_gated_until_phase_14` Placeholder and Require Working
--    Hours in V2 Driver Eligibility Predicates & `set_request_availability`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_driver_v2_profile_eligible(
  p_rider_id uuid,
  p_require_requests_enabled boolean DEFAULT true
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    JOIN public.service_settings s ON s.id = 1
    JOIN public.driver_portraits dp ON dp.id = r.approved_portrait_id
    JOIN public.ambulances a ON a.rider_id = r.id
      AND a.is_primary = true
      AND a.review_status = 'approved'
    JOIN public.ambulance_photos ap ON ap.ambulance_id = a.id
      AND ap.rider_id = r.id
      AND ap.is_current = true
      AND ap.review_status = 'approved'
    WHERE r.id = p_rider_id
      AND p.account_status = 'active'
      AND r.approval_status = 'approved'
      AND (NOT p_require_requests_enabled OR r.requests_enabled = true)
      AND r.is_dues_blocked = false
      AND r.unpaid_cash_rides_count < s.max_unpaid_cash_rides
      AND r.rate_paise_per_km IS NOT NULL
      AND r.rate_paise_per_km > 0
      AND dp.rider_id = r.id
      AND dp.is_current = true
      AND dp.review_status = 'approved'
      AND NOT EXISTS (
        SELECT 1
        FROM public.ambulance_facility_assignments afa
        WHERE afa.ambulance_id = a.id
          AND afa.verification_status <> 'verified'
      )
      AND EXISTS (
        SELECT 1
        FROM public.driver_service_locations dsl
        JOIN public.service_cities sc ON sc.id = dsl.city_id
        WHERE dsl.rider_id = r.id
          AND dsl.approval_status = 'approved'
          AND dsl.is_active = true
          AND sc.is_active = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.driver_availability_rules dar
        WHERE dar.rider_id = r.id
      )
      AND (
        SELECT count(*)
        FROM unnest(ARRAY[
          'driving_license',
          'aadhaar_or_id',
          'vehicle_rc',
          'vehicle_insurance',
          'ambulance_permit'
        ]::public.rider_document_type[]) AS req_type
        WHERE EXISTS (
          SELECT 1
          FROM (
            SELECT rd.verification_status
            FROM public.rider_documents rd
            WHERE rd.rider_id = r.id
              AND rd.document_type = req_type
            ORDER BY rd.created_at DESC, rd.id DESC
            LIMIT 1
          ) latest_doc
          WHERE latest_doc.verification_status = 'verified'
        )
      ) = 5
  );
$$;

REVOKE ALL ON FUNCTION public.is_driver_v2_profile_eligible(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_driver_v2_profile_eligible(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_driver_v2_eligibility(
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
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_primary_ambulance public.ambulances%ROWTYPE;
  v_has_primary_ambulance boolean := false;

  v_account_active boolean;
  v_driver_approved boolean;
  v_within_cash_dues_limit boolean;
  v_kyc_documents_verified boolean;
  v_portrait_approved boolean;
  v_primary_ambulance_approved boolean;
  v_ambulance_photo_approved boolean;
  v_facilities_verified boolean;
  v_service_city_approved boolean;
  v_rate_configured boolean;
  v_working_hours_configured boolean;
  v_requests_enabled boolean;

  v_req_doc_types text[] := ARRAY[
    'driving_license',
    'aadhaar_or_id',
    'vehicle_rc',
    'vehicle_insurance',
    'ambulance_permit'
  ];
  v_doc_type text;
  v_latest_doc_status public.document_verification_status;
  v_missing_or_unverified_docs text[] := ARRAY[]::text[];
  v_blocking_reasons text[] := ARRAY[]::text[];
  v_is_eligible_for_requests boolean;
  v_is_currently_receiving_requests boolean;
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

  IF NOT v_is_service_role AND v_caller_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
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
      RAISE EXCEPTION '[NOT_FOUND] Driver profile not found.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = p_rider_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_is_service_role
       AND v_rider.user_id <> v_caller_id
       AND NOT public.auth_is_admin()
    THEN
      RAISE EXCEPTION '[FORBIDDEN] You do not have permission to inspect another driver''s eligibility.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_rider.user_id;
  SELECT * INTO v_settings FROM public.service_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_account_active := (v_profile.account_status = 'active');
  v_driver_approved := (v_rider.approval_status = 'approved');
  v_within_cash_dues_limit := (
    v_rider.is_dues_blocked = false
    AND v_rider.unpaid_cash_rides_count < v_settings.max_unpaid_cash_rides
  );

  FOREACH v_doc_type IN ARRAY v_req_doc_types LOOP
    v_latest_doc_status := NULL;
    SELECT rd.verification_status
    INTO v_latest_doc_status
    FROM public.rider_documents rd
    WHERE rd.rider_id = v_rider.id
      AND rd.document_type = v_doc_type::public.rider_document_type
    ORDER BY rd.created_at DESC, rd.id DESC
    LIMIT 1;

    IF v_latest_doc_status IS DISTINCT FROM 'verified'::public.document_verification_status THEN
      v_missing_or_unverified_docs := array_append(v_missing_or_unverified_docs, v_doc_type);
    END IF;
  END LOOP;
  v_kyc_documents_verified := (COALESCE(array_length(v_missing_or_unverified_docs, 1), 0) = 0);

  v_portrait_approved := (
    v_rider.approved_portrait_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.driver_portraits dp
      WHERE dp.id = v_rider.approved_portrait_id
        AND dp.rider_id = v_rider.id
        AND dp.is_current = true
        AND dp.review_status = 'approved'
    )
  );

  SELECT *
  INTO v_primary_ambulance
  FROM public.ambulances a
  WHERE a.rider_id = v_rider.id
    AND a.is_primary = true
  ORDER BY (a.review_status = 'approved') DESC, a.created_at DESC
  LIMIT 1;
  v_has_primary_ambulance := FOUND;

  v_primary_ambulance_approved := (
    v_has_primary_ambulance
    AND v_primary_ambulance.review_status = 'approved'
  );

  v_ambulance_photo_approved := (
    v_has_primary_ambulance
    AND EXISTS (
      SELECT 1
      FROM public.ambulance_photos ap
      WHERE ap.ambulance_id = v_primary_ambulance.id
        AND ap.rider_id = v_rider.id
        AND ap.is_current = true
        AND ap.review_status = 'approved'
    )
  );

  v_facilities_verified := (
    v_has_primary_ambulance
    AND NOT EXISTS (
      SELECT 1
      FROM public.ambulance_facility_assignments afa
      WHERE afa.ambulance_id = v_primary_ambulance.id
        AND afa.verification_status <> 'verified'
    )
  );

  v_service_city_approved := EXISTS (
    SELECT 1
    FROM public.driver_service_locations dsl
    JOIN public.service_cities sc ON sc.id = dsl.city_id
    WHERE dsl.rider_id = v_rider.id
      AND dsl.approval_status = 'approved'
      AND dsl.is_active = true
      AND sc.is_active = true
  );

  v_rate_configured := (
    v_rider.rate_paise_per_km IS NOT NULL
    AND v_rider.rate_paise_per_km > 0
  );

  v_working_hours_configured := EXISTS (
    SELECT 1
    FROM public.driver_availability_rules dar
    WHERE dar.rider_id = v_rider.id
  );

  v_requests_enabled := v_rider.requests_enabled;

  IF NOT v_account_active THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'ACCOUNT_SUSPENDED');
  END IF;
  IF v_rider.approval_status = 'suspended' THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'DRIVER_SUSPENDED');
  ELSIF NOT v_driver_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'DRIVER_NOT_APPROVED');
  END IF;
  IF NOT v_within_cash_dues_limit THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'COMMISSION_DUES_LIMIT_REACHED');
  END IF;
  IF NOT v_kyc_documents_verified THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'KYC_DOCUMENTS_INCOMPLETE');
  END IF;
  IF NOT v_portrait_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'PORTRAIT_NOT_APPROVED');
  END IF;
  IF NOT v_primary_ambulance_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'AMBULANCE_NOT_APPROVED');
  END IF;
  IF NOT v_ambulance_photo_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'AMBULANCE_PHOTO_NOT_APPROVED');
  END IF;
  IF NOT v_facilities_verified THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'FACILITIES_NOT_VERIFIED');
  END IF;
  IF NOT v_service_city_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'SERVICE_CITY_NOT_APPROVED');
  END IF;
  IF NOT v_rate_configured THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RATE_NOT_SET');
  END IF;
  IF NOT v_working_hours_configured THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'WORKING_HOURS_NOT_CONFIGURED');
  END IF;

  v_is_eligible_for_requests := (
    v_account_active
    AND v_driver_approved
    AND v_within_cash_dues_limit
    AND v_kyc_documents_verified
    AND v_portrait_approved
    AND v_primary_ambulance_approved
    AND v_ambulance_photo_approved
    AND v_facilities_verified
    AND v_service_city_approved
    AND v_rate_configured
    AND v_working_hours_configured
  );

  IF NOT v_requests_enabled THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'REQUESTS_DISABLED');
  END IF;

  v_is_currently_receiving_requests := (
    v_is_eligible_for_requests
    AND v_requests_enabled
  );

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'is_eligible_for_requests', v_is_eligible_for_requests,
    'is_currently_receiving_requests', v_is_currently_receiving_requests,
    'requests_enabled', v_requests_enabled,
    'checks', jsonb_build_object(
      'account_active', v_account_active,
      'driver_approved', v_driver_approved,
      'within_cash_dues_limit', v_within_cash_dues_limit,
      'kyc_documents_verified', v_kyc_documents_verified,
      'portrait_approved', v_portrait_approved,
      'primary_ambulance_approved', v_primary_ambulance_approved,
      'ambulance_photo_approved', v_ambulance_photo_approved,
      'facilities_verified', v_facilities_verified,
      'service_city_approved', v_service_city_approved,
      'rate_configured', v_rate_configured,
      'working_hours_configured', v_working_hours_configured,
      'requests_enabled', v_requests_enabled
    ),
    'missing_or_unverified_documents', to_jsonb(v_missing_or_unverified_docs),
    'dues_summary', jsonb_build_object(
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
      'commission_due_paise', v_rider.commission_due_paise,
      'is_dues_blocked', v_rider.is_dues_blocked
    ),
    'blocking_reasons', to_jsonb(v_blocking_reasons)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_driver_v2_eligibility(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_v2_eligibility(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Phase 15 Broadcast Predicate: `public.is_driver_v2_slot_eligible`
--    Checks complete V2 profile + opt-in eligibility AND >= 1 feasible future
--    start in the rolling calendar horizon. Service role / internal RPCs only.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_driver_v2_slot_eligible(
  p_rider_id uuid,
  p_distance_metres integer,
  p_reference_time timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
BEGIN
  IF p_rider_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_distance_metres IS NULL OR p_distance_metres <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Route distance in metres must be a positive integer.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN public.is_driver_v2_profile_eligible(p_rider_id, true)
     AND private.has_driver_available_slot(
       p_rider_id,
       p_distance_metres,
       COALESCE(p_reference_time, now())
     );
END;
$$;

REVOKE ALL ON FUNCTION public.is_driver_v2_slot_eligible(uuid, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_driver_v2_slot_eligible(uuid, integer, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 9. Authorized Slot Preview Wrapper: `public.preview_driver_available_slots`
--    Permits only `service_role`, admins, or the owning driver to preview
--    feasible starts. Never exposes private leave reasons or booking details.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_driver_available_slots(
  p_distance_metres integer,
  p_from_date date DEFAULT NULL,
  p_to_date date DEFAULT NULL,
  p_rider_id uuid DEFAULT NULL,
  p_exclude_booking_id uuid DEFAULT NULL,
  p_reference_time timestamptz DEFAULT now()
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
  v_caller_id uuid;
  v_is_admin boolean := false;
  v_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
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
      RAISE EXCEPTION '[FORBIDDEN] Driver profile is required.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = p_rider_id;

    IF NOT v_is_service_role AND NOT v_is_admin THEN
      IF NOT FOUND OR v_rider.user_id <> v_caller_id THEN
        RAISE EXCEPTION '[FORBIDDEN] You do not have permission to inspect another driver''s available slots.'
          USING ERRCODE = 'P0001';
      END IF;
    ELSIF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver not found.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'start_at', s.start_at,
        'expected_end_at', s.expected_end_at,
        'occupied_until', s.occupied_until,
        'duration_minutes', s.duration_minutes,
        'turnaround_minutes', s.turnaround_minutes
      )
      ORDER BY s.start_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_slots
  FROM private.compute_driver_available_slots(
    v_rider.id,
    p_distance_metres,
    p_from_date,
    p_to_date,
    p_exclude_booking_id,
    COALESCE(p_reference_time, now())
  ) AS s;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'timezone', v_settings.calendar_timezone,
    'horizon_days', v_settings.calendar_horizon_days,
    'slot_grid_minutes', v_settings.slot_grid_minutes,
    'turnaround_minutes', v_settings.turnaround_minutes,
    'planning_speed_kmh', v_settings.planning_speed_kmh,
    'distance_metres', p_distance_metres,
    'slots', v_slots
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_driver_available_slots(integer, date, date, uuid, uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_driver_available_slots(integer, date, date, uuid, uuid, timestamptz) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 14 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
