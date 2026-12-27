-- ============================================================================
-- Phase 11, Migration 1: Intake Mode Compatibility Controls & Legacy Gates
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Intake Mode Enum & Service Settings Column
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.intake_mode AS ENUM ('legacy', 'paused', 'v2');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.service_settings
  ADD COLUMN IF NOT EXISTS intake_mode public.intake_mode NOT NULL DEFAULT 'legacy';

CREATE OR REPLACE VIEW public.public_service_settings
WITH (security_invoker = false)
AS
SELECT
  city_name,
  emergency_phone,
  per_km_rate_paise,
  base_fare_paise,
  minimum_fare_paise,
  road_distance_multiplier,
  donation_preset_amounts_paise,
  ngo_80g_registration_number,
  idle_location_interval_seconds,
  active_ride_location_interval_seconds,
  intake_mode
FROM public.service_settings
WHERE id = 1;

REVOKE ALL ON public.public_service_settings FROM PUBLIC;
GRANT SELECT ON public.public_service_settings TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Server-Side Intake Gate Helpers (service_role / SECURITY DEFINER RPCs)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_legacy_intake_enabled()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_mode public.intake_mode;
BEGIN
  SELECT s.intake_mode
  INTO v_mode
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mode = 'paused' THEN
    RAISE EXCEPTION '[INTAKE_PAUSED] Ambulance booking intake is temporarily paused. Please call the emergency helpline for assistance.'
      USING ERRCODE = 'P0001';
  ELSIF v_mode = 'v2' THEN
    RAISE EXCEPTION '[CLIENT_UPGRADE_REQUIRED] Legacy ambulance booking creation is disabled. Please update your app to use V2 requests.'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_legacy_intake_enabled() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_legacy_intake_enabled() TO service_role;

CREATE OR REPLACE FUNCTION public.assert_legacy_offer_response_enabled()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_mode public.intake_mode;
BEGIN
  SELECT s.intake_mode
  INTO v_mode
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mode = 'v2' THEN
    RAISE EXCEPTION '[CLIENT_UPGRADE_REQUIRED] Legacy booking offer responses are disabled in V2 mode. Please update your app.'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_legacy_offer_response_enabled() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_legacy_offer_response_enabled() TO service_role;

CREATE OR REPLACE FUNCTION public.assert_v2_intake_enabled()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_mode public.intake_mode;
BEGIN
  SELECT s.intake_mode
  INTO v_mode
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mode = 'paused' THEN
    RAISE EXCEPTION '[INTAKE_PAUSED] Ambulance request intake is temporarily paused. Please call the emergency helpline for assistance.'
      USING ERRCODE = 'P0001';
  ELSIF v_mode = 'legacy' THEN
    RAISE EXCEPTION '[CLIENT_UPGRADE_REQUIRED] V2 ambulance request intake is not enabled yet.'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_v2_intake_enabled() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_v2_intake_enabled() TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Update public.admin_update_service_settings(p_payload jsonb)
--    Allowlist and audit intake_mode transitions ('legacy' | 'paused' | 'v2').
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
    'intake_mode'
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

  -- Initialize from existing row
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

  -- Parse & validate provided keys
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
    updated_by = v_actor_id,
    updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_after;

  -- Synchronize rider dues blocks immediately when max_unpaid_cash_rides changes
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
    'intake_mode', v_before.intake_mode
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
-- 4. Gate Legacy Creation & Wave Dispatch RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dispatch_next_booking_wave(
  p_booking_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_wave integer;
  v_radius integer;
  v_expires_at timestamptz;
  v_candidate record;
  v_offer public.booking_offers%ROWTYPE;
  v_offers_arr jsonb[] := ARRAY[]::jsonb[];
  v_offered_user_ids uuid[] := ARRAY[]::uuid[];
  v_from_status public.booking_status;
BEGIN
  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status NOT IN ('requested', 'offering')
     OR v_booking.assigned_rider_id IS NOT NULL
  THEN
    RETURN jsonb_build_object(
      'escalated', false,
      'reason', 'booking_not_dispatchable',
      'status', v_booking.status,
      'offers', '[]'::jsonb,
      'offered_rider_user_ids', '[]'::jsonb
    );
  END IF;

  IF v_booking.status = 'offering' AND EXISTS (
    SELECT 1
    FROM public.booking_offers bo
    WHERE bo.booking_id = p_booking_id
      AND bo.status = 'pending'
      AND bo.expires_at > now()
  ) THEN
    RETURN jsonb_build_object(
      'escalated', false,
      'reason', 'pending_offers_still_active',
      'status', v_booking.status,
      'offers', '[]'::jsonb,
      'offered_rider_user_ids', '[]'::jsonb
    );
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_settings.intake_mode = 'v2' THEN
    RAISE EXCEPTION '[CLIENT_UPGRADE_REQUIRED] Legacy wave dispatch is disabled in V2 intake mode.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_settings.intake_mode = 'paused'
     AND v_booking.status = 'requested'
     AND v_booking.current_wave = 0
  THEN
    RAISE EXCEPTION '[INTAKE_PAUSED] New legacy booking dispatch is paused.'
      USING ERRCODE = 'P0001';
  END IF;

  v_from_status := v_booking.status;

  FOR v_wave IN (v_booking.current_wave + 1)..v_settings.max_offer_waves LOOP
    IF v_settings.max_offer_waves <= 1 THEN
      v_radius := v_settings.max_matching_radius_meters;
    ELSE
      v_radius := round(
        v_settings.initial_matching_radius_meters
        + ((v_settings.max_matching_radius_meters - v_settings.initial_matching_radius_meters)::numeric * (v_wave - 1))
          / (v_settings.max_offer_waves - 1)
      )::integer;
    END IF;

    v_offers_arr := ARRAY[]::jsonb[];
    v_offered_user_ids := ARRAY[]::uuid[];
    v_expires_at := now() + make_interval(secs => v_settings.offer_timeout_seconds);

    FOR v_candidate IN
      SELECT
        r.id AS rider_id,
        r.user_id,
        extensions.ST_Distance(rl.location, v_booking.pickup_location) AS distance_meters
      FROM public.riders r
      JOIN public.rider_locations rl ON rl.rider_id = r.id
      WHERE r.user_id <> v_booking.user_id
        AND public.is_rider_dispatch_eligible(r.id) = true
        AND extensions.ST_DWithin(rl.location, v_booking.pickup_location, v_radius)
        AND NOT EXISTS (
          SELECT 1
          FROM public.booking_offers bo
          WHERE bo.booking_id = p_booking_id
            AND bo.rider_id = r.id
        )
      ORDER BY extensions.ST_Distance(rl.location, v_booking.pickup_location) ASC, r.id ASC
      LIMIT v_settings.offer_batch_size
    LOOP
      INSERT INTO public.booking_offers (
        booking_id,
        rider_id,
        wave_number,
        distance_meters,
        status,
        expires_at
      )
      VALUES (
        p_booking_id,
        v_candidate.rider_id,
        v_wave,
        v_candidate.distance_meters,
        'pending',
        v_expires_at
      )
      RETURNING * INTO v_offer;

      v_offers_arr := array_append(v_offers_arr, to_jsonb(v_offer));
      v_offered_user_ids := array_append(v_offered_user_ids, v_candidate.user_id);
    END LOOP;

    IF COALESCE(array_length(v_offers_arr, 1), 0) > 0 THEN
      PERFORM set_config('app.skip_booking_status_event', 'on', true);

      UPDATE public.bookings
      SET
        status = 'offering',
        current_wave = v_wave
      WHERE id = p_booking_id;

      PERFORM set_config('app.skip_booking_status_event', 'off', true);

      INSERT INTO public.booking_events (
        booking_id,
        event_type,
        from_status,
        to_status,
        actor_id,
        actor_role,
        metadata
      )
      VALUES (
        p_booking_id,
        'wave_dispatched',
        v_from_status,
        'offering',
        NULL,
        'system',
        jsonb_build_object(
          'wave_number', v_wave,
          'radius_meters', v_radius,
          'offer_count', array_length(v_offers_arr, 1)
        )
      );

      RETURN jsonb_build_object(
        'escalated', true,
        'status', 'offering',
        'wave_number', v_wave,
        'radius_meters', v_radius,
        'offers', to_jsonb(v_offers_arr),
        'offered_rider_user_ids', to_jsonb(v_offered_user_ids)
      );
    END IF;
  END LOOP;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = 'no_rider_available',
    current_wave = v_settings.max_offer_waves
  WHERE id = p_booking_id;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  INSERT INTO public.booking_events (
    booking_id,
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
    'no_rider_available',
    v_from_status,
    'no_rider_available',
    NULL,
    'system',
    jsonb_build_object('waves_attempted', v_settings.max_offer_waves)
  );

  RETURN jsonb_build_object(
    'escalated', false,
    'status', 'no_rider_available',
    'offers', '[]'::jsonb,
    'offered_rider_user_ids', '[]'::jsonb,
    'emergency_phone', v_settings.emergency_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_next_booking_wave(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_next_booking_wave(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_booking_and_dispatch_wave(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_pickup_address text,
  p_destination_lat double precision,
  p_destination_lng double precision,
  p_destination_address text,
  p_payment_method public.ride_payment_method DEFAULT 'cash',
  p_pickup_landmark text DEFAULT NULL,
  p_patient_name text DEFAULT NULL,
  p_patient_phone text DEFAULT NULL,
  p_emergency_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_pickup_address text;
  v_destination_address text;
  v_pickup_landmark text;
  v_patient_name text;
  v_patient_phone text;
  v_emergency_notes text;
  v_estimate jsonb;
  v_estimated_distance integer;
  v_estimated_fare integer;
  v_per_km_rate integer;
  v_base_fare integer;
  v_commission_rate_bps integer;
  v_commission_paise integer;
  v_emergency_phone text;
  v_booking_code text;
  v_booking public.bookings%ROWTYPE;
  v_dispatch jsonb;
  v_attempt integer := 0;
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

  PERFORM public.assert_legacy_intake_enabled();

  v_pickup_address := NULLIF(trim(COALESCE(p_pickup_address, '')), '');
  v_destination_address := NULLIF(trim(COALESCE(p_destination_address, '')), '');
  v_pickup_landmark := NULLIF(trim(COALESCE(p_pickup_landmark, '')), '');
  v_patient_name := NULLIF(trim(COALESCE(p_patient_name, '')), '');
  v_emergency_notes := NULLIF(trim(COALESCE(p_emergency_notes, '')), '');

  v_patient_phone := NULLIF(
    regexp_replace(trim(COALESCE(p_patient_phone, '')), '[\s\-()]', '', 'g'),
    ''
  );
  IF v_patient_phone ~ '^[6-9]\d{9}$' THEN
    v_patient_phone := '+91' || v_patient_phone;
  ELSIF v_patient_phone ~ '^0[6-9]\d{9}$' THEN
    v_patient_phone := '+91' || substr(v_patient_phone, 2);
  ELSIF v_patient_phone ~ '^91[6-9]\d{9}$' THEN
    v_patient_phone := '+' || v_patient_phone;
  END IF;

  IF v_pickup_address IS NULL
     OR length(v_pickup_address) < 3
     OR length(v_pickup_address) > 500
     OR v_destination_address IS NULL
     OR length(v_destination_address) < 3
     OR length(v_destination_address) > 500
     OR p_payment_method IS NULL
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup address (3-500 chars), destination address (3-500 chars), and valid payment method are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF (v_pickup_landmark IS NOT NULL AND length(v_pickup_landmark) > 200)
     OR (v_patient_name IS NOT NULL AND length(v_patient_name) > 120)
     OR (v_emergency_notes IS NOT NULL AND length(v_emergency_notes) > 500)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Optional booking text fields exceed maximum allowed lengths.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_patient_phone IS NOT NULL AND v_patient_phone !~ '^\+[1-9]\d{7,14}$' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Patient phone number must be in valid E.164 format.'
      USING ERRCODE = 'P0001';
  END IF;

  v_estimate := public.estimate_ambulance_fare(
    p_pickup_lat,
    p_pickup_lng,
    p_destination_lat,
    p_destination_lng
  );

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.user_id = v_user_id
      AND b.status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')
  ) THEN
    RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] You already have an active ambulance booking.'
      USING ERRCODE = 'P0001';
  END IF;

  v_estimated_distance := (v_estimate ->> 'estimated_distance_meters')::integer;
  v_estimated_fare := (v_estimate ->> 'estimated_fare_paise')::integer;
  v_per_km_rate := (v_estimate ->> 'per_km_rate_paise')::integer;
  v_base_fare := (v_estimate ->> 'base_fare_paise')::integer;
  v_commission_rate_bps := (v_estimate ->> 'commission_rate_bps')::integer;
  v_emergency_phone := v_estimate ->> 'emergency_phone';
  v_commission_paise := round((v_estimated_fare::numeric * v_commission_rate_bps) / 10000.0)::integer;

  LOOP
    v_attempt := v_attempt + 1;
    v_booking_code := 'DF-'
      || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD')
      || '-'
      || upper(substring(encode(extensions.gen_random_bytes(4), 'hex') from 1 for 6));

    BEGIN
      INSERT INTO public.bookings (
        booking_code,
        user_id,
        status,
        dispatch_mode,
        payment_method,
        pickup_location,
        pickup_lat,
        pickup_lng,
        pickup_address,
        pickup_landmark,
        destination_location,
        destination_lat,
        destination_lng,
        destination_address,
        patient_name,
        patient_phone,
        emergency_notes,
        current_wave,
        estimated_distance_meters,
        per_km_rate_paise_snapshot,
        base_fare_paise_snapshot,
        estimated_fare_paise,
        agreed_fare_paise,
        commission_rate_bps_snapshot,
        commission_amount_paise
      )
      VALUES (
        v_booking_code,
        v_user_id,
        'requested',
        'auto',
        p_payment_method,
        extensions.ST_SetSRID(extensions.ST_MakePoint(p_pickup_lng, p_pickup_lat), 4326)::extensions.geography,
        p_pickup_lat,
        p_pickup_lng,
        v_pickup_address,
        v_pickup_landmark,
        extensions.ST_SetSRID(extensions.ST_MakePoint(p_destination_lng, p_destination_lat), 4326)::extensions.geography,
        p_destination_lat,
        p_destination_lng,
        v_destination_address,
        v_patient_name,
        v_patient_phone,
        v_emergency_notes,
        0,
        v_estimated_distance,
        v_per_km_rate,
        v_base_fare,
        v_estimated_fare,
        v_estimated_fare,
        v_commission_rate_bps,
        v_commission_paise
      )
      RETURNING * INTO v_booking;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint = 'idx_bookings_one_active_per_user' THEN
          RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] You already have an active ambulance booking.'
            USING ERRCODE = 'P0001';
        END IF;
        IF v_attempt >= 3 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  INSERT INTO public.booking_events (
    booking_id,
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_booking.id,
    'booking_created',
    NULL,
    'requested',
    v_user_id,
    'user',
    jsonb_build_object(
      'payment_method', p_payment_method,
      'estimated_distance_meters', v_estimated_distance,
      'estimated_fare_paise', v_estimated_fare
    )
  );

  v_dispatch := public.dispatch_next_booking_wave(v_booking.id);

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_booking.id;

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_booking),
    'offers', COALESCE(v_dispatch -> 'offers', '[]'::jsonb),
    'offered_rider_user_ids', COALESCE(v_dispatch -> 'offered_rider_user_ids', '[]'::jsonb),
    'emergency_phone', COALESCE(v_dispatch ->> 'emergency_phone', v_emergency_phone)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_and_dispatch_wave(double precision, double precision, text, double precision, double precision, text, public.ride_payment_method, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_and_dispatch_wave(double precision, double precision, text, double precision, double precision, text, public.ride_payment_method, text, text, text, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Gate Legacy Offer Responses Against V2 Cutover (Allow Drain in 'paused')
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_booking_offer(
  p_offer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_booking_id uuid;
  v_offer_rider_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_offer public.booking_offers%ROWTYPE;
  v_updated_offer public.booking_offers%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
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

  IF p_offer_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Offer ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_caller_rider_id := public.auth_current_rider_id();
  IF v_caller_rider_id IS NULL THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.assert_legacy_offer_response_enabled();

  SELECT bo.booking_id, bo.rider_id
  INTO v_booking_id, v_offer_rider_id
  FROM public.booking_offers bo
  WHERE bo.id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking offer not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to respond to this offer.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict global lock acquisition order: bookings -> riders -> booking_offers
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.user_id = v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You cannot accept an offer for your own booking.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_caller_rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Rider profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.booking_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  -- In-transaction re-verification
  IF v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Rider account is not approved for dispatch.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.is_dues_blocked = true
     OR v_rider.unpaid_cash_rides_count >= v_settings.max_unpaid_cash_rides
  THEN
    RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending cash-ride commission dues before accepting rides.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = v_caller_rider_id
      AND b.id <> v_booking_id
      AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  ) THEN
    RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Rider is already assigned to another active booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.rider_locations rl
    WHERE rl.rider_id = v_caller_rider_id
      AND rl.updated_at >= now() - make_interval(secs => v_settings.location_stale_seconds)
  ) THEN
    RAISE EXCEPTION '[RIDER_LOCATION_STALE] Fresh GPS location is required to accept a booking offer.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS NOT NULL
     OR v_booking.status = 'accepted'
  THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'offering' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking is not open for offer acceptance (%).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'superseded' THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'expired' OR v_offer.expires_at <= now() THEN
    RAISE EXCEPTION '[OFFER_EXPIRED] Booking offer has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Offer is no longer pending (%).', v_offer.status
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    assigned_rider_id = v_caller_rider_id,
    status = 'accepted',
    dispatch_mode = 'auto'
  WHERE id = v_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  UPDATE public.booking_offers
  SET
    status = 'accepted',
    responded_at = now()
  WHERE id = p_offer_id
  RETURNING * INTO v_updated_offer;

  UPDATE public.booking_offers
  SET
    status = 'superseded',
    responded_at = now()
  WHERE booking_id = v_booking_id
    AND id <> p_offer_id
    AND status = 'pending';

  INSERT INTO public.booking_events (
    booking_id,
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_booking_id,
    'offer_accepted',
    'offering',
    'accepted',
    v_user_id,
    'rider',
    jsonb_build_object(
      'offer_id', p_offer_id,
      'rider_id', v_caller_rider_id
    )
  );

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'offer', to_jsonb(v_updated_offer)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_booking_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_booking_offer(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reject_booking_offer(
  p_offer_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_booking_id uuid;
  v_offer_rider_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_offer public.booking_offers%ROWTYPE;
  v_updated_offer public.booking_offers%ROWTYPE;
  v_clean_reason text;
  v_escalation jsonb := NULL;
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

  IF p_offer_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Offer ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  v_caller_rider_id := public.auth_current_rider_id();
  IF v_caller_rider_id IS NULL THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.assert_legacy_offer_response_enabled();

  SELECT bo.booking_id, bo.rider_id
  INTO v_booking_id, v_offer_rider_id
  FROM public.booking_offers bo
  WHERE bo.id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking offer not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to respond to this offer.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Deterministic lock order: bookings -> booking_offers
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.booking_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  IF v_booking.assigned_rider_id IS NOT NULL
     OR v_booking.status = 'accepted'
  THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'offering' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking is not open for offer responses (%).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'expired'
     OR (v_offer.status = 'pending' AND v_offer.expires_at <= now())
  THEN
    RAISE EXCEPTION '[OFFER_EXPIRED] Booking offer has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'superseded' THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Offer is no longer pending (%).', v_offer.status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.booking_offers
  SET
    status = 'rejected',
    responded_at = now(),
    rejection_reason = v_clean_reason
  WHERE id = p_offer_id
  RETURNING * INTO v_updated_offer;

  INSERT INTO public.booking_events (
    booking_id,
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_booking_id,
    'offer_rejected',
    v_booking.status,
    v_booking.status,
    v_user_id,
    'rider',
    jsonb_build_object(
      'offer_id', p_offer_id,
      'rider_id', v_caller_rider_id,
      'reason', v_clean_reason
    )
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.booking_offers bo
    WHERE bo.booking_id = v_booking_id
      AND bo.status = 'pending'
      AND bo.expires_at > now()
  ) THEN
    v_escalation := public.dispatch_next_booking_wave(v_booking_id);
  END IF;

  RETURN jsonb_build_object(
    'offer', to_jsonb(v_updated_offer),
    'escalation', v_escalation
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_booking_offer(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_booking_offer(uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 11 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
