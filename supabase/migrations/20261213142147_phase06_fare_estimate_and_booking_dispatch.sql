-- ============================================================================
-- Phase 6, Migration 1: Service-Area Helper, Per-KM Fare Estimation,
-- Atomic Booking Creation & Wave Dispatch Engine
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper RPC: public.is_point_in_service_area(p_lat, p_lng)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_point_in_service_area(
  p_lat double precision,
  p_lng double precision
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_settings public.service_settings%ROWTYPE;
  v_point extensions.geography;
BEGIN
  IF p_lat IS NULL
     OR p_lng IS NULL
     OR NOT (p_lat BETWEEN -90 AND 90)
     OR NOT (p_lng BETWEEN -180 AND 180)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Coordinates must be valid latitude [-90, 90] and longitude [-180, 180].'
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

  v_point := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_lng, p_lat),
    4326
  )::extensions.geography;

  IF v_settings.service_polygon IS NOT NULL THEN
    RETURN COALESCE(extensions.ST_Covers(v_settings.service_polygon, v_point), false);
  END IF;

  RETURN COALESCE(
    extensions.ST_DWithin(v_point, v_settings.service_center, v_settings.service_radius_meters),
    false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_point_in_service_area(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_point_in_service_area(double precision, double precision) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.estimate_ambulance_fare(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.estimate_ambulance_fare(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_destination_lat double precision,
  p_destination_lng double precision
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
  v_settings public.service_settings%ROWTYPE;
  v_pickup_geog extensions.geography;
  v_dest_geog extensions.geography;
  v_straight_meters double precision;
  v_distance_meters integer;
  v_estimated_fare integer;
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
  END IF;

  IF p_pickup_lat IS NULL
     OR p_pickup_lng IS NULL
     OR NOT (p_pickup_lat BETWEEN -90 AND 90)
     OR NOT (p_pickup_lng BETWEEN -180 AND 180)
     OR p_destination_lat IS NULL
     OR p_destination_lng IS NULL
     OR NOT (p_destination_lat BETWEEN -90 AND 90)
     OR NOT (p_destination_lng BETWEEN -180 AND 180)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup and destination coordinates must be valid latitude [-90, 90] and longitude [-180, 180].'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_point_in_service_area(p_pickup_lat, p_pickup_lng)
     OR NOT public.is_point_in_service_area(p_destination_lat, p_destination_lng)
  THEN
    RAISE EXCEPTION '[OUT_OF_SERVICE_AREA] Pickup or destination is outside the configured service area.'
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

  v_pickup_geog := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_pickup_lng, p_pickup_lat),
    4326
  )::extensions.geography;
  v_dest_geog := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_destination_lng, p_destination_lat),
    4326
  )::extensions.geography;

  v_straight_meters := extensions.ST_Distance(v_pickup_geog, v_dest_geog);
  v_distance_meters := GREATEST(
    0,
    round(v_straight_meters * v_settings.road_distance_multiplier)::integer
  );
  v_estimated_fare := GREATEST(
    v_settings.minimum_fare_paise,
    v_settings.base_fare_paise
      + round((v_distance_meters::numeric / 1000.0) * v_settings.per_km_rate_paise)::integer
  );

  RETURN jsonb_build_object(
    'estimated_distance_meters', v_distance_meters,
    'estimated_fare_paise', v_estimated_fare,
    'per_km_rate_paise', v_settings.per_km_rate_paise,
    'base_fare_paise', v_settings.base_fare_paise,
    'minimum_fare_paise', v_settings.minimum_fare_paise,
    'road_distance_multiplier', v_settings.road_distance_multiplier,
    'commission_rate_bps', v_settings.commission_rate_bps,
    'emergency_phone', v_settings.emergency_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION public.estimate_ambulance_fare(double precision, double precision, double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.estimate_ambulance_fare(double precision, double precision, double precision, double precision) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Internal RPC: public.dispatch_next_booking_wave(p_booking_id) (service_role ONLY)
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
      WHERE public.is_rider_dispatch_eligible(r.id) = true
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

-- ----------------------------------------------------------------------------
-- 4. RPC: public.create_booking_and_dispatch_wave(...)
-- ----------------------------------------------------------------------------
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
     OR v_destination_address IS NULL
     OR length(v_destination_address) < 3
     OR p_payment_method IS NULL
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup address, destination address, and valid payment method are required.'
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
-- 5. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 6 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
