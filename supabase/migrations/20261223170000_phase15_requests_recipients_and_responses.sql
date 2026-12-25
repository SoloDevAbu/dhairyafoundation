-- ============================================================================
-- Phase 15, Migration 1 (Task 15.1): Ambulance Requests, Request Recipients,
-- Driver Responses, Event/Notification Links, Expiry Settings & Request Creation
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Service Settings Extensions (Expiry & V2 Request Rate Limits)
-- ----------------------------------------------------------------------------
ALTER TABLE public.service_settings
  ADD COLUMN IF NOT EXISTS request_expiry_seconds integer NOT NULL DEFAULT 900
    CHECK (request_expiry_seconds BETWEEN 60 AND 86400),
  ADD COLUMN IF NOT EXISTS request_rate_limit_max integer NOT NULL DEFAULT 10
    CHECK (request_rate_limit_max BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS request_rate_limit_window_seconds integer NOT NULL DEFAULT 600
    CHECK (request_rate_limit_window_seconds BETWEEN 60 AND 3600);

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
    'earliest_pickup_departure_minutes',
    'request_expiry_seconds',
    'request_rate_limit_max',
    'request_rate_limit_window_seconds'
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
  v_request_expiry_seconds integer;
  v_request_rate_limit_max integer;
  v_request_rate_limit_window_seconds integer;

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
  v_request_expiry_seconds := v_before.request_expiry_seconds;
  v_request_rate_limit_max := v_before.request_rate_limit_max;
  v_request_rate_limit_window_seconds := v_before.request_rate_limit_window_seconds;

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

  IF p_payload ? 'request_expiry_seconds' THEN
    IF jsonb_typeof(p_payload -> 'request_expiry_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_expiry_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'request_expiry_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 60 OR v_num > 86400 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_expiry_seconds must be an integer between 60 and 86400.' USING ERRCODE = 'P0001';
    END IF;
    v_request_expiry_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'request_rate_limit_max' THEN
    IF jsonb_typeof(p_payload -> 'request_rate_limit_max') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_rate_limit_max must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'request_rate_limit_max')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_rate_limit_max must be an integer between 1 and 100.' USING ERRCODE = 'P0001';
    END IF;
    v_request_rate_limit_max := v_num::integer;
  END IF;

  IF p_payload ? 'request_rate_limit_window_seconds' THEN
    IF jsonb_typeof(p_payload -> 'request_rate_limit_window_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_rate_limit_window_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'request_rate_limit_window_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 60 OR v_num > 3600 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] request_rate_limit_window_seconds must be an integer between 60 and 3600.' USING ERRCODE = 'P0001';
    END IF;
    v_request_rate_limit_window_seconds := v_num::integer;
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
     AND v_request_expiry_seconds IS NOT DISTINCT FROM v_before.request_expiry_seconds
     AND v_request_rate_limit_max IS NOT DISTINCT FROM v_before.request_rate_limit_max
     AND v_request_rate_limit_window_seconds IS NOT DISTINCT FROM v_before.request_rate_limit_window_seconds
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
    request_expiry_seconds = v_request_expiry_seconds,
    request_rate_limit_max = v_request_rate_limit_max,
    request_rate_limit_window_seconds = v_request_rate_limit_window_seconds,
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
    'earliest_pickup_departure_minutes', v_before.earliest_pickup_departure_minutes,
    'request_expiry_seconds', v_before.request_expiry_seconds,
    'request_rate_limit_max', v_before.request_rate_limit_max,
    'request_rate_limit_window_seconds', v_before.request_rate_limit_window_seconds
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
    'request_expiry_seconds', v_after.request_expiry_seconds,
    'request_rate_limit_max', v_after.request_rate_limit_max,
    'request_rate_limit_window_seconds', v_after.request_rate_limit_window_seconds,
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
-- 2. V2 Request & Response Enums
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.v2_request_status AS ENUM (
    'created',
    'broadcasting',
    'collecting',
    'no_drivers_available',
    'confirmed',
    'expired',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.v2_response_status AS ENUM (
    'pending',
    'accepted',
    'rejected',
    'withdrawn',
    'selected',
    'not_selected',
    'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 3. `public.ambulance_requests`
-- ----------------------------------------------------------------------------
CREATE TABLE public.ambulance_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  city_id uuid NOT NULL REFERENCES public.service_cities (id) ON DELETE RESTRICT,
  pickup_location extensions.geography(Point, 4326) NOT NULL,
  pickup_lat double precision NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lng double precision NOT NULL CHECK (pickup_lng BETWEEN -180 AND 180),
  pickup_address text NOT NULL CHECK (char_length(trim(pickup_address)) BETWEEN 3 AND 500),
  pickup_coarse_label text NOT NULL CHECK (char_length(trim(pickup_coarse_label)) BETWEEN 2 AND 160),
  destination_location extensions.geography(Point, 4326) NOT NULL,
  destination_lat double precision NOT NULL CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lng double precision NOT NULL CHECK (destination_lng BETWEEN -180 AND 180),
  destination_address text NOT NULL CHECK (char_length(trim(destination_address)) BETWEEN 3 AND 500),
  destination_coarse_label text NOT NULL CHECK (char_length(trim(destination_coarse_label)) BETWEEN 2 AND 160),
  distance_metres integer NOT NULL CHECK (distance_metres > 0),
  status public.v2_request_status NOT NULL DEFAULT 'created',
  expires_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_ambulance_requests_one_collecting_per_user
  ON public.ambulance_requests (user_id)
  WHERE status = 'collecting';

CREATE INDEX idx_ambulance_requests_user_created
  ON public.ambulance_requests (user_id, created_at DESC, id DESC);

CREATE INDEX idx_ambulance_requests_collecting_expires
  ON public.ambulance_requests (expires_at)
  WHERE status = 'collecting';

CREATE INDEX idx_ambulance_requests_city_status_created
  ON public.ambulance_requests (city_id, status, created_at DESC);

CREATE OR REPLACE FUNCTION public.sync_ambulance_request_geographies()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF NEW.pickup_lat IS NOT NULL AND NEW.pickup_lng IS NOT NULL THEN
    NEW.pickup_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.pickup_lng, NEW.pickup_lat),
      4326
    )::extensions.geography;
  END IF;

  IF NEW.destination_lat IS NOT NULL AND NEW.destination_lng IS NOT NULL THEN
    NEW.destination_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.destination_lng, NEW.destination_lat),
      4326
    )::extensions.geography;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ambulance_requests_sync_geographies
  BEFORE INSERT OR UPDATE ON public.ambulance_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_ambulance_request_geographies();

CREATE TRIGGER trg_ambulance_requests_set_updated_at
  BEFORE UPDATE ON public.ambulance_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_ambulance_request_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  CASE OLD.status
    WHEN 'created' THEN
      v_allowed := NEW.status = 'broadcasting';
    WHEN 'broadcasting' THEN
      v_allowed := NEW.status IN ('collecting', 'no_drivers_available');
    WHEN 'collecting' THEN
      v_allowed := NEW.status IN ('no_drivers_available', 'confirmed', 'expired', 'cancelled');
    ELSE
      v_allowed := false;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition ambulance request status from % to %.', OLD.status, NEW.status
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'cancelled' THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ambulance_requests_state_machine
  BEFORE UPDATE ON public.ambulance_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_ambulance_request_state_machine();

ALTER TABLE public.ambulance_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ambulance_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ambulance_requests TO authenticated, service_role;
GRANT ALL ON TABLE public.ambulance_requests TO service_role;

-- Drivers never read `ambulance_requests` directly so exact owner addresses stay private.
CREATE POLICY ambulance_requests_select_owner_or_admin
  ON public.ambulance_requests
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

-- ----------------------------------------------------------------------------
-- 4. `public.request_recipients`
-- ----------------------------------------------------------------------------
CREATE TABLE public.request_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.ambulance_requests (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  ambulance_id uuid NOT NULL REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  invited_at timestamptz NOT NULL DEFAULT now(),
  notification_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_request_recipients_request_rider UNIQUE (request_id, rider_id),
  CONSTRAINT uq_request_recipients_composite UNIQUE (id, request_id, rider_id)
);

CREATE INDEX idx_request_recipients_rider_invited
  ON public.request_recipients (rider_id, invited_at DESC, id DESC);

CREATE INDEX idx_request_recipients_request
  ON public.request_recipients (request_id);

ALTER TABLE public.request_recipients ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.request_recipients FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.request_recipients TO authenticated, service_role;
GRANT ALL ON TABLE public.request_recipients TO service_role;

CREATE POLICY request_recipients_select_own_or_admin
  ON public.request_recipients
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
    OR EXISTS (
      SELECT 1
      FROM public.ambulance_requests ar
      WHERE ar.id = request_id
        AND ar.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- ----------------------------------------------------------------------------
-- 5. `public.driver_responses`
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL UNIQUE,
  request_id uuid NOT NULL,
  rider_id uuid NOT NULL,
  ambulance_id uuid NOT NULL REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  status public.v2_response_status NOT NULL DEFAULT 'pending',
  responded_at timestamptz,
  rate_paise_per_km integer CHECK (rate_paise_per_km IS NULL OR rate_paise_per_km > 0),
  estimated_fare_paise integer CHECK (estimated_fare_paise IS NULL OR estimated_fare_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_driver_responses_recipient_composite
    FOREIGN KEY (recipient_id, request_id, rider_id)
    REFERENCES public.request_recipients (id, request_id, rider_id)
    ON DELETE CASCADE,
  CONSTRAINT chk_driver_responses_accepted_terms CHECK (
    status <> 'accepted'
    OR (
      rate_paise_per_km IS NOT NULL
      AND rate_paise_per_km > 0
      AND estimated_fare_paise IS NOT NULL
      AND estimated_fare_paise >= 0
      AND responded_at IS NOT NULL
    )
  )
);

CREATE UNIQUE INDEX idx_driver_responses_one_selected_per_request
  ON public.driver_responses (request_id)
  WHERE status = 'selected';

CREATE INDEX idx_driver_responses_request_status_time
  ON public.driver_responses (request_id, status, responded_at ASC, id ASC);

CREATE INDEX idx_driver_responses_rider_status_created
  ON public.driver_responses (rider_id, status, created_at DESC, id DESC);

CREATE TRIGGER trg_driver_responses_set_updated_at
  BEFORE UPDATE ON public.driver_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_driver_response_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  CASE OLD.status
    WHEN 'pending' THEN
      v_allowed := NEW.status IN ('accepted', 'rejected', 'expired');
    WHEN 'accepted' THEN
      v_allowed := NEW.status IN ('withdrawn', 'selected', 'not_selected', 'expired');
    ELSE
      v_allowed := false;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition driver response status from % to %.', OLD.status, NEW.status
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_driver_responses_state_machine
  BEFORE UPDATE ON public.driver_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_driver_response_state_machine();

ALTER TABLE public.driver_responses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_responses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_responses TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_responses TO service_role;

CREATE POLICY driver_responses_select_scoped
  ON public.driver_responses
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
    OR (
      status IN ('accepted', 'selected')
      AND EXISTS (
        SELECT 1
        FROM public.ambulance_requests ar
        WHERE ar.id = request_id
          AND ar.user_id = (SELECT auth.uid())
          AND public.auth_is_active_user()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 6. Extend `public.booking_events` for Request & Response Lifecycles
-- ----------------------------------------------------------------------------
ALTER TABLE public.booking_events
  ALTER COLUMN booking_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.ambulance_requests (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS response_id uuid REFERENCES public.driver_responses (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS request_from_status public.v2_request_status,
  ADD COLUMN IF NOT EXISTS request_to_status public.v2_request_status,
  ADD COLUMN IF NOT EXISTS response_from_status public.v2_response_status,
  ADD COLUMN IF NOT EXISTS response_to_status public.v2_response_status;

DO $$ BEGIN
  ALTER TABLE public.booking_events
    ADD CONSTRAINT chk_booking_events_subject_present
    CHECK (booking_id IS NOT NULL OR request_id IS NOT NULL OR response_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_booking_events_request_created
  ON public.booking_events (request_id, created_at ASC)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_booking_events_response_created
  ON public.booking_events (response_id, created_at ASC)
  WHERE response_id IS NOT NULL;

DROP POLICY IF EXISTS booking_events_select_participant_or_admin ON public.booking_events;
CREATE POLICY booking_events_select_participant_or_admin
  ON public.booking_events
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (
      booking_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.id = booking_id
          AND (
            (b.user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
            OR (
              b.assigned_rider_id IS NOT NULL
              AND b.assigned_rider_id = public.auth_current_rider_id()
            )
          )
      )
    )
    OR (
      request_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.ambulance_requests ar
        WHERE ar.id = request_id
          AND ar.user_id = (SELECT auth.uid())
          AND public.auth_is_active_user()
      )
    )
    OR (
      response_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.driver_responses dr
        WHERE dr.id = response_id
          AND dr.rider_id = public.auth_current_rider_id()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 7. Extend `public.notifications` for Durable V2 Delivery Intents
--    Preserves existing blood, contact, and legacy booking notifications.
-- ----------------------------------------------------------------------------
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.ambulance_requests (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS recipient_id uuid REFERENCES public.request_recipients (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES public.bookings (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'fcm'
    CHECK (channel IN ('fcm', 'sms', 'in_app')),
  ADD COLUMN IF NOT EXISTS schedule_revision integer NOT NULL DEFAULT 0
    CHECK (schedule_revision >= 0),
  ADD COLUMN IF NOT EXISTS reminder_offset_minutes integer NOT NULL DEFAULT -1
    CHECK (reminder_offset_minutes >= -1),
  ADD COLUMN IF NOT EXISTS due_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0
    CHECK (retry_count >= 0),
  ADD COLUMN IF NOT EXISTS next_retry_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_state text NOT NULL DEFAULT 'pending'
    CHECK (delivery_state IN ('pending', 'processing', 'delivered', 'partial', 'retry_scheduled', 'failed', 'skipped', 'superseded')),
  ADD COLUMN IF NOT EXISTS device_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS last_attempted_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Backfill pre-existing legacy/blood notifications so historical rows are not treated as due V2 intents.
UPDATE public.notifications
SET
  delivery_state = CASE fcm_status
    WHEN 'sent' THEN 'delivered'
    WHEN 'partial' THEN 'partial'
    WHEN 'failed' THEN 'failed'
    WHEN 'skipped' THEN 'skipped'
    ELSE 'delivered'
  END,
  delivered_at = CASE
    WHEN fcm_status IN ('sent', 'partial') THEN COALESCE(delivered_at, created_at)
    ELSE delivered_at
  END
WHERE request_id IS NULL
  AND recipient_id IS NULL
  AND booking_id IS NULL
  AND delivery_state = 'pending';

DROP TRIGGER IF EXISTS trg_notifications_set_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_set_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_v2_intent_unique
  ON public.notifications (
    type,
    COALESCE(request_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(booking_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(recipient_id, '00000000-0000-0000-0000-000000000000'::uuid),
    user_id,
    channel,
    schedule_revision,
    reminder_offset_minutes
  )
  WHERE request_id IS NOT NULL OR booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_pending_due
  ON public.notifications (due_at ASC, next_retry_at ASC, created_at ASC, id ASC)
  WHERE delivery_state IN ('pending', 'retry_scheduled');

CREATE INDEX IF NOT EXISTS idx_notifications_request_id
  ON public.notifications (request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_id
  ON public.notifications (recipient_id)
  WHERE recipient_id IS NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.request_recipients
    ADD CONSTRAINT fk_request_recipients_notification
    FOREIGN KEY (notification_id)
    REFERENCES public.notifications (id)
    ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 8. Private Helper: Derive Safe Coarse Route Labels (Zero Address Leakage)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.derive_coarse_route_label(
  p_lat double precision,
  p_lng double precision,
  p_known_city_label text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_city_label text;
  v_point extensions.geography;
BEGIN
  IF p_known_city_label IS NOT NULL AND char_length(trim(p_known_city_label)) >= 2 THEN
    RETURN trim(p_known_city_label);
  END IF;

  v_point := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_lng, p_lat),
    4326
  )::extensions.geography;

  SELECT sc.label
  INTO v_city_label
  FROM public.service_cities sc
  WHERE sc.is_active = true
    AND extensions.ST_Covers(sc.boundary, v_point)
  ORDER BY sc.code ASC, sc.id ASC
  LIMIT 1;

  IF v_city_label IS NOT NULL THEN
    RETURN v_city_label;
  END IF;

  RETURN format(
    'Outstation (~%s, %s)',
    to_char(round(p_lat::numeric, 1), 'FM990.0'),
    to_char(round(p_lng::numeric, 1), 'FM990.0')
  );
END;
$$;

REVOKE ALL ON FUNCTION private.derive_coarse_route_label(double precision, double precision, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.derive_coarse_route_label(double precision, double precision, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 9. RPC: public.create_ambulance_request(...)
--    Atomically validates intake mode, idempotency replay, pins, distance,
--    city resolution, rate limit, owner single-open-request constraint,
--    and snapshots every eligible pickup-city driver into recipients,
--    pending responses, and durable notification intents.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_ambulance_request(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_pickup_address text,
  p_destination_lat double precision,
  p_destination_lng double precision,
  p_destination_address text,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_settings public.service_settings%ROWTYPE;
  v_pickup_address text;
  v_destination_address text;
  v_pickup_geog extensions.geography;
  v_dest_geog extensions.geography;
  v_city_count integer := 0;
  v_city_id uuid;
  v_city_label text;
  v_pickup_coarse_label text;
  v_destination_coarse_label text;
  v_straight_metres double precision;
  v_distance_metres integer;
  v_request_hash text;
  v_idem_row record;
  v_rate_bucket text;
  v_rate_res jsonb;
  v_expires_at timestamptz;
  v_request public.ambulance_requests%ROWTYPE;
  v_candidate record;
  v_recipient_id uuid;
  v_notif_id uuid;
  v_recipient_count integer := 0;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
  v_expired_req record;
  v_expired_resp_count integer;
  v_payload jsonb;
  v_request_json jsonb;
  v_constraint text;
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

  PERFORM public.assert_v2_intake_enabled();

  -- Validate coordinates and addresses before acquiring locks or consuming rate-limit budget.
  IF p_pickup_lat IS NULL
     OR p_pickup_lng IS NULL
     OR p_destination_lat IS NULL
     OR p_destination_lng IS NULL
     OR NOT (p_pickup_lat >= -90 AND p_pickup_lat <= 90)
     OR NOT (p_pickup_lng >= -180 AND p_pickup_lng <= 180)
     OR NOT (p_destination_lat >= -90 AND p_destination_lat <= 90)
     OR NOT (p_destination_lng >= -180 AND p_destination_lng <= 180)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup and destination coordinates must be valid latitude [-90, 90] and longitude [-180, 180].'
      USING ERRCODE = 'P0001';
  END IF;

  v_pickup_address := NULLIF(trim(COALESCE(p_pickup_address, '')), '');
  v_destination_address := NULLIF(trim(COALESCE(p_destination_address, '')), '');

  IF v_pickup_address IS NULL
     OR char_length(v_pickup_address) < 3
     OR char_length(v_pickup_address) > 500
     OR v_destination_address IS NULL
     OR char_length(v_destination_address) < 3
     OR char_length(v_destination_address) > 500
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup and destination addresses must be between 3 and 500 characters.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock owner profile so concurrent submissions and idempotency checks serialize cleanly.
  PERFORM 1
  FROM public.profiles p
  WHERE p.id = v_user_id
  FOR UPDATE;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'pickup_lat', p_pickup_lat,
            'pickup_lng', p_pickup_lng,
            'pickup_address', v_pickup_address,
            'destination_lat', p_destination_lat,
            'destination_lng', p_destination_lng,
            'destination_address', v_destination_address
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'create_ambulance_request'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'create_ambulance_request'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different ambulance request payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_pickup_geog := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_pickup_lng, p_pickup_lat),
    4326
  )::extensions.geography;
  v_dest_geog := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_destination_lng, p_destination_lat),
    4326
  )::extensions.geography;

  v_straight_metres := extensions.ST_Distance(v_pickup_geog, v_dest_geog);
  v_distance_metres := round(v_straight_metres * v_settings.road_distance_multiplier)::integer;

  IF v_distance_metres IS NULL OR v_distance_metres <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup and destination must be distinct locations with positive distance.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Resolve pickup city against active boundaries (never reject outstation destinations).
  SELECT
    count(*)::integer,
    (array_agg(sc.id ORDER BY sc.code ASC, sc.id ASC))[1],
    (array_agg(sc.label ORDER BY sc.code ASC, sc.id ASC))[1]
  INTO v_city_count, v_city_id, v_city_label
  FROM public.service_cities sc
  WHERE sc.is_active = true
    AND extensions.ST_Covers(sc.boundary, v_pickup_geog);

  IF v_city_count = 0 THEN
    RAISE EXCEPTION '[UNSUPPORTED_PICKUP] Pickup location is outside all active service cities.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_city_count >= 2 THEN
    RAISE EXCEPTION '[AMBIGUOUS_CITY] Pickup location matches multiple active service cities. Please adjust the pickup pin.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Synchronously expire any past-due collecting requests for this owner before checking open limit.
  FOR v_expired_req IN
    SELECT ar.id, ar.expires_at
    FROM public.ambulance_requests ar
    WHERE ar.user_id = v_user_id
      AND ar.status = 'collecting'
      AND ar.expires_at <= v_now
    ORDER BY ar.id ASC
    FOR UPDATE
  LOOP
    UPDATE public.ambulance_requests
    SET status = 'expired'
    WHERE id = v_expired_req.id;

    UPDATE public.driver_responses
    SET status = 'expired'
    WHERE request_id = v_expired_req.id
      AND status IN ('pending', 'accepted');
    GET DIAGNOSTICS v_expired_resp_count = ROW_COUNT;

    UPDATE public.notifications
    SET
      delivery_state = 'superseded',
      fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END
    WHERE request_id = v_expired_req.id
      AND delivery_state IN ('pending', 'retry_scheduled');

    INSERT INTO public.booking_events (
      request_id,
      event_type,
      request_from_status,
      request_to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_expired_req.id,
      'request_expired',
      'collecting',
      'expired',
      NULL,
      'system',
      jsonb_build_object(
        'expired_at', v_now,
        'deadline_at', v_expired_req.expires_at,
        'expired_responses_count', v_expired_resp_count,
        'reason', 'synchronous_deadline_check'
      )
    );
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.ambulance_requests ar
    WHERE ar.user_id = v_user_id
      AND ar.status = 'collecting'
  ) THEN
    RAISE EXCEPTION '[REQUEST_ALREADY_OPEN] You already have an open ambulance request collecting driver responses.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Enforce per-user request creation rate limit (after idempotency replay & validation).
  v_rate_bucket := 'create_ambulance_request:user:' || encode(
    extensions.digest(convert_to(v_user_id::text, 'UTF8'), 'sha256'),
    'hex'
  );
  v_rate_res := public.check_and_increment_rate_limit(
    v_rate_bucket,
    v_settings.request_rate_limit_window_seconds,
    v_settings.request_rate_limit_max
  );

  IF NOT COALESCE((v_rate_res ->> 'allowed')::boolean, false) THEN
    RAISE EXCEPTION '[RATE_LIMITED] Too many ambulance requests. Please wait % seconds before trying again.',
      COALESCE((v_rate_res ->> 'retry_after_seconds')::integer, 60)
      USING ERRCODE = 'P0001';
  END IF;

  v_pickup_coarse_label := private.derive_coarse_route_label(p_pickup_lat, p_pickup_lng, v_city_label);
  v_destination_coarse_label := private.derive_coarse_route_label(p_destination_lat, p_destination_lng, NULL);
  v_expires_at := v_now + make_interval(secs => v_settings.request_expiry_seconds);

  BEGIN
    INSERT INTO public.ambulance_requests (
      user_id,
      city_id,
      pickup_location,
      pickup_lat,
      pickup_lng,
      pickup_address,
      pickup_coarse_label,
      destination_location,
      destination_lat,
      destination_lng,
      destination_address,
      destination_coarse_label,
      distance_metres,
      status,
      expires_at
    )
    VALUES (
      v_user_id,
      v_city_id,
      v_pickup_geog,
      p_pickup_lat,
      p_pickup_lng,
      v_pickup_address,
      v_pickup_coarse_label,
      v_dest_geog,
      p_destination_lat,
      p_destination_lng,
      v_destination_address,
      v_destination_coarse_label,
      v_distance_metres,
      'created',
      v_expires_at
    )
    RETURNING * INTO v_request;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'idx_ambulance_requests_one_collecting_per_user' THEN
        RAISE EXCEPTION '[REQUEST_ALREADY_OPEN] You already have an open ambulance request collecting driver responses.'
          USING ERRCODE = 'P0001';
      END IF;
      RAISE;
  END;

  INSERT INTO public.booking_events (
    request_id,
    event_type,
    request_from_status,
    request_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_request.id,
    'request_created',
    NULL,
    'created',
    v_user_id,
    'user',
    jsonb_build_object(
      'city_id', v_city_id,
      'distance_metres', v_distance_metres,
      'expires_at', v_expires_at
    )
  );

  UPDATE public.ambulance_requests
  SET status = 'broadcasting'
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  -- Enumerate every eligible driver serving the pickup city once (excluding self,
  -- independent of live GPS or device token registration).
  FOR v_candidate IN
    SELECT DISTINCT ON (r.id)
      r.id AS rider_id,
      r.user_id AS driver_user_id,
      a.id AS ambulance_id
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    JOIN public.driver_service_locations dsl ON dsl.rider_id = r.id
    JOIN public.ambulances a
      ON a.rider_id = r.id
     AND a.is_primary = true
     AND a.review_status = 'approved'
    WHERE r.user_id <> v_user_id
      AND p.account_status = 'active'
      AND r.approval_status = 'approved'
      AND r.requests_enabled = true
      AND r.is_dues_blocked = false
      AND r.rate_paise_per_km IS NOT NULL
      AND r.rate_paise_per_km > 0
      AND dsl.city_id = v_city_id
      AND dsl.approval_status = 'approved'
      AND dsl.is_active = true
      AND public.is_driver_v2_slot_eligible(r.id, v_distance_metres, v_now) = true
    ORDER BY r.id ASC
  LOOP
    INSERT INTO public.request_recipients (
      request_id,
      rider_id,
      ambulance_id,
      invited_at
    )
    VALUES (
      v_request.id,
      v_candidate.rider_id,
      v_candidate.ambulance_id,
      v_now
    )
    RETURNING id INTO v_recipient_id;

    INSERT INTO public.driver_responses (
      recipient_id,
      request_id,
      rider_id,
      ambulance_id,
      status
    )
    VALUES (
      v_recipient_id,
      v_request.id,
      v_candidate.rider_id,
      v_candidate.ambulance_id,
      'pending'
    );

    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      body,
      data,
      fcm_status,
      sms_status,
      request_id,
      recipient_id,
      channel,
      schedule_revision,
      reminder_offset_minutes,
      due_at,
      delivery_state
    )
    VALUES (
      v_candidate.driver_user_id,
      'v2_ambulance_request',
      'New Ambulance Request',
      format(
        'Route: %s -> %s (%s km). Tap to review and respond.',
        v_pickup_coarse_label,
        v_destination_coarse_label,
        to_char(round(v_distance_metres::numeric / 1000.0, 1), 'FM999990.0')
      ),
      jsonb_build_object(
        'type', 'v2_ambulance_request',
        'request_id', v_request.id,
        'recipient_id', v_recipient_id,
        'pickup_coarse_label', v_pickup_coarse_label,
        'destination_coarse_label', v_destination_coarse_label,
        'distance_metres', v_distance_metres,
        'expires_at', v_expires_at
      ),
      'pending',
      'not_applicable',
      v_request.id,
      v_recipient_id,
      'fcm',
      0,
      -1,
      v_now,
      'pending'
    )
    RETURNING id INTO v_notif_id;

    UPDATE public.request_recipients
    SET notification_id = v_notif_id
    WHERE id = v_recipient_id;

    v_recipient_count := v_recipient_count + 1;
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END LOOP;

  IF v_recipient_count > 0 THEN
    UPDATE public.ambulance_requests
    SET status = 'collecting'
    WHERE id = v_request.id
    RETURNING * INTO v_request;

    INSERT INTO public.booking_events (
      request_id,
      event_type,
      request_from_status,
      request_to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_request.id,
      'request_broadcasted',
      'broadcasting',
      'collecting',
      v_user_id,
      'user',
      jsonb_build_object(
        'city_id', v_city_id,
        'recipient_count', v_recipient_count,
        'expires_at', v_expires_at
      )
    );
  ELSE
    UPDATE public.ambulance_requests
    SET status = 'no_drivers_available'
    WHERE id = v_request.id
    RETURNING * INTO v_request;

    INSERT INTO public.booking_events (
      request_id,
      event_type,
      request_from_status,
      request_to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_request.id,
      'request_no_drivers_available',
      'broadcasting',
      'no_drivers_available',
      v_user_id,
      'user',
      jsonb_build_object(
        'city_id', v_city_id,
        'recipient_count', 0
      )
    );
  END IF;

  v_request_json := jsonb_build_object(
    'contract_version', 'v2',
    'id', v_request.id,
    'user_id', v_request.user_id,
    'city_id', v_request.city_id,
    'city_label', v_city_label,
    'pickup_lat', v_request.pickup_lat,
    'pickup_lng', v_request.pickup_lng,
    'pickup_address', v_request.pickup_address,
    'pickup_coarse_label', v_request.pickup_coarse_label,
    'destination_lat', v_request.destination_lat,
    'destination_lng', v_request.destination_lng,
    'destination_address', v_request.destination_address,
    'destination_coarse_label', v_request.destination_coarse_label,
    'distance_metres', v_request.distance_metres,
    'status', v_request.status,
    'expires_at', v_request.expires_at,
    'cancelled_at', v_request.cancelled_at,
    'cancellation_reason', v_request.cancellation_reason,
    'created_at', v_request.created_at,
    'updated_at', v_request.updated_at
  );

  v_payload := jsonb_build_object(
    'request', v_request_json,
    'recipient_count', v_recipient_count,
    'notification_intent_ids', to_jsonb(v_intent_ids),
    'emergency_phone', v_settings.emergency_phone
  );

  IF p_idempotency_key IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id,
      scope,
      idempotency_key,
      request_hash,
      response_status,
      response_body
    )
    VALUES (
      v_user_id,
      'create_ambulance_request',
      p_idempotency_key::text,
      v_request_hash,
      201,
      v_payload
    );
  END IF;

  RETURN v_payload;
END;
$$;

REVOKE ALL ON FUNCTION public.create_ambulance_request(double precision, double precision, text, double precision, double precision, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_ambulance_request(double precision, double precision, text, double precision, double precision, text, uuid) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 15 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
