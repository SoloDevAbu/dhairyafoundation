-- ============================================================================
-- Phase 6 Hardening Migration: Deadlock-Free Offer Expiry, Payment-Safe
-- Cancellation/Reassignment, Self-Dispatch Guard, State Error Accuracy & SQL
-- Bounds Validation
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update public.dispatch_next_booking_wave(p_booking_id)
--    Exclude booking requester's own rider account (prevent self-dispatch).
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

-- ----------------------------------------------------------------------------
-- 2. Update public.create_booking_and_dispatch_wave(...)
--    Mirror Zod string length bounds directly in SQL for direct RPC calls.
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
-- 3. Update public.accept_booking_offer(p_offer_id)
--    - Prevent self-acceptance (booking.user_id = auth.uid())
--    - Check booking.status <> 'offering' before offer.status = 'superseded'
--      so cancelled bookings raise INVALID_STATE_TRANSITION.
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

-- ----------------------------------------------------------------------------
-- 4. Update public.reject_booking_offer(p_offer_id, p_reason)
--    - Check booking.status <> 'offering' before offer.status = 'superseded'
--    - Enforce reason max length <= 500 chars
-- ----------------------------------------------------------------------------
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
-- 5. Update public.process_expired_booking_offers() (service_role ONLY)
--    Fix lock-order inversion: select candidate booking_ids unlocked, then
--    lock bookings FOR UPDATE BEFORE updating booking_offers!
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_expired_booking_offers()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_expired_count integer := 0;
  v_row_expired integer := 0;
  v_processed_count integer := 0;
  v_booking_ids uuid[] := ARRAY[]::uuid[];
  v_booking_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_esc jsonb;
  v_escalations jsonb[] := ARRAY[]::jsonb[];
BEGIN
  SELECT COALESCE(array_agg(DISTINCT bo.booking_id ORDER BY bo.booking_id), ARRAY[]::uuid[])
  INTO v_booking_ids
  FROM public.booking_offers bo
  WHERE bo.status = 'pending'
    AND bo.expires_at <= now();

  FOREACH v_booking_id IN ARRAY v_booking_ids LOOP
    SELECT *
    INTO v_booking
    FROM public.bookings
    WHERE id = v_booking_id
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    UPDATE public.booking_offers
    SET
      status = 'expired',
      responded_at = now()
    WHERE booking_id = v_booking_id
      AND status = 'pending'
      AND expires_at <= now();

    GET DIAGNOSTICS v_row_expired = ROW_COUNT;
    v_expired_count := v_expired_count + v_row_expired;

    IF v_booking.status = 'offering'
       AND v_booking.assigned_rider_id IS NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.booking_offers bo
         WHERE bo.booking_id = v_booking_id
           AND bo.status = 'pending'
           AND bo.expires_at > now()
       )
    THEN
      v_processed_count := v_processed_count + 1;
      v_esc := public.dispatch_next_booking_wave(v_booking_id);
      v_escalations := array_append(
        v_escalations,
        jsonb_build_object(
          'booking_id', v_booking_id,
          'result', v_esc
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_offers_count', v_expired_count,
    'processed_bookings_count', v_processed_count,
    'escalations', to_jsonb(v_escalations)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_expired_booking_offers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_expired_booking_offers() TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Update public.cancel_booking(p_booking_id, p_reason)
--    - Enforce reason max length <= 500 chars
--    - Guard user/rider cancellation after captured online payment
--    - On admin cancellation with captured online payment, reverse rider's
--      online_earnings_payable_paise + append admin_adjustment ledger entry
--    - Fail open ('created'/'authorized') ride_payments on cancellation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id uuid,
  p_reason text DEFAULT NULL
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
  v_audit_actor_role text;
  v_clean_reason text;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_target_status public.booking_status;
  v_captured_payment public.ride_payments%ROWTYPE;
  v_paid_rider public.riders%ROWTYPE;
  v_new_payable bigint;
  v_has_open_payments boolean := false;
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

  IF NOT v_is_service_role AND v_actor_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Cancellation reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock bookings FIRST
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_is_service_role OR public.auth_is_admin() THEN
    v_actor_role := 'admin';
    v_audit_actor_role := CASE
      WHEN v_is_service_role AND v_actor_id IS NULL THEN 'service_role'
      ELSE 'admin'
    END;
    v_target_status := 'cancelled_by_admin';

    IF v_booking.status NOT IN (
      'requested',
      'offering',
      'no_rider_available',
      'accepted',
      'arrived_at_pickup',
      'in_progress'
    ) THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot be cancelled.', v_booking.status
        USING ERRCODE = 'P0001';
    END IF;

    IF v_clean_reason IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A cancellation reason is required for admin cancellations.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_booking.user_id = v_actor_id THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;

    v_actor_role := 'user';
    v_target_status := 'cancelled_by_user';

    IF v_booking.status NOT IN (
      'requested',
      'offering',
      'no_rider_available',
      'accepted',
      'arrived_at_pickup'
    ) THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot be cancelled by user.', v_booking.status
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_booking.assigned_rider_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.riders r
    WHERE r.id = v_booking.assigned_rider_id
      AND r.user_id = v_actor_id
  ) THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;

    v_actor_role := 'rider';
    v_target_status := 'cancelled_by_rider';

    IF v_booking.status NOT IN ('accepted', 'arrived_at_pickup') THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot be cancelled by rider.', v_booking.status
        USING ERRCODE = 'P0001';
    END IF;

    IF v_clean_reason IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A cancellation reason is required for rider cancellations.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to cancel this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Payment safety checks (lock order: bookings -> riders -> ride_payments)
  IF v_booking.ride_payment_status = 'captured' THEN
    IF v_actor_role IN ('user', 'rider') THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot cancel booking after online ride payment has been captured; please contact support.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_captured_payment
    FROM public.ride_payments
    WHERE booking_id = p_booking_id
      AND status = 'captured'
    LIMIT 1;

    IF FOUND AND v_captured_payment.rider_id IS NOT NULL THEN
      SELECT *
      INTO v_paid_rider
      FROM public.riders
      WHERE id = v_captured_payment.rider_id
      FOR UPDATE;

      IF FOUND THEN
        IF v_paid_rider.online_earnings_payable_paise < v_captured_payment.rider_net_amount_paise THEN
          RAISE EXCEPTION '[CONFLICT] Cannot cancel booking because captured rider earnings have already been settled offline.'
            USING ERRCODE = 'P0001';
        END IF;

        v_new_payable := v_paid_rider.online_earnings_payable_paise - v_captured_payment.rider_net_amount_paise;
        PERFORM set_config('app.bypass_column_guard', 'on', true);

        UPDATE public.riders
        SET online_earnings_payable_paise = v_new_payable
        WHERE id = v_paid_rider.id;

        INSERT INTO public.rider_commission_ledger (
          rider_id,
          booking_id,
          entry_type,
          commission_delta_paise,
          rider_net_earnings_delta_paise,
          unpaid_cash_rides_delta,
          commission_due_after_paise,
          unpaid_cash_rides_after,
          notes,
          created_by
        )
        VALUES (
          v_paid_rider.id,
          p_booking_id,
          'admin_adjustment',
          0,
          -v_captured_payment.rider_net_amount_paise,
          0,
          v_paid_rider.commission_due_paise,
          v_paid_rider.unpaid_cash_rides_count,
          'Reversed online ride net earnings upon admin booking cancellation',
          v_actor_id
        );
      END IF;
    END IF;
  END IF;

  UPDATE public.ride_payments
  SET
    status = 'failed',
    failure_reason = 'Booking cancelled before capture'
  WHERE booking_id = p_booking_id
    AND status IN ('created', 'authorized');

  v_has_open_payments := FOUND;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = v_target_status,
    cancelled_by = v_actor_id,
    cancellation_reason = v_clean_reason,
    commission_settled = CASE
      WHEN v_booking.ride_payment_status = 'captured' THEN false
      ELSE commission_settled
    END,
    ride_payment_status = CASE
      WHEN v_has_open_payments AND ride_payment_status IN ('created', 'authorized') THEN 'failed'::public.payment_status
      ELSE ride_payment_status
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  UPDATE public.booking_offers
  SET
    status = 'superseded',
    responded_at = now()
  WHERE booking_id = p_booking_id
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
    p_booking_id,
    'booking_cancelled',
    v_booking.status,
    v_target_status,
    v_actor_id,
    v_actor_role,
    jsonb_build_object(
      'reason', v_clean_reason,
      'assigned_rider_id', v_booking.assigned_rider_id
    )
  );

  IF v_actor_role = 'admin' THEN
    PERFORM public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_audit_actor_role,
      p_action := 'booking.cancelled_by_admin',
      p_entity_type := 'booking',
      p_entity_id := p_booking_id,
      p_before_state := jsonb_build_object(
        'status', v_booking.status,
        'assigned_rider_id', v_booking.assigned_rider_id,
        'ride_payment_status', v_booking.ride_payment_status
      ),
      p_after_state := jsonb_build_object(
        'status', v_updated_booking.status,
        'cancelled_at', v_updated_booking.cancelled_at,
        'ride_payment_status', v_updated_booking.ride_payment_status
      ),
      p_reason := v_clean_reason
    );
  END IF;

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'cancelled_by_role', v_actor_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_booking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Update public.admin_assign_or_reassign_rider(p_booking_id, p_rider_id, p_reason)
--    - Enforce reason 3..500 chars
--    - Reject assigning a rider to their own booking
--    - Map idx_bookings_one_active_per_user violation to [ACTIVE_BOOKING_EXISTS]
--    - Reassign in-flight ('created'/'authorized') and captured ride_payments
--      net earnings + ledger entries cleanly in deterministic lock order
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_assign_or_reassign_rider(
  p_booking_id uuid,
  p_rider_id uuid,
  p_reason text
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
  v_clean_reason text;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_prev_rider public.riders%ROWTYPE;
  v_rider_profile public.profiles%ROWTYPE;
  v_prev_rider_id uuid;
  v_is_reassignment boolean;
  v_captured_payment public.ride_payments%ROWTYPE;
  v_constraint text;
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
    v_actor_role := 'service_role';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_booking_id IS NULL
     OR p_rider_id IS NULL
     OR v_clean_reason IS NULL
     OR length(v_clean_reason) < 3
     OR length(v_clean_reason) > 500
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID, rider ID, and reason (3-500 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict lock ordering: bookings -> riders (ordered by id ASC if two riders)
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_prev_rider_id := v_booking.assigned_rider_id;

  IF v_prev_rider_id IS NOT NULL AND v_prev_rider_id <> p_rider_id THEN
    IF v_prev_rider_id < p_rider_id THEN
      SELECT * INTO v_prev_rider FROM public.riders WHERE id = v_prev_rider_id FOR UPDATE;
      SELECT * INTO v_rider FROM public.riders WHERE id = p_rider_id FOR UPDATE;
    ELSE
      SELECT * INTO v_rider FROM public.riders WHERE id = p_rider_id FOR UPDATE;
      SELECT * INTO v_prev_rider FROM public.riders WHERE id = v_prev_rider_id FOR UPDATE;
    END IF;
  ELSE
    SELECT * INTO v_rider FROM public.riders WHERE id = p_rider_id FOR UPDATE;
  END IF;

  IF v_rider.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status NOT IN (
    'requested',
    'offering',
    'no_rider_available',
    'accepted',
    'arrived_at_pickup'
  ) THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot assign or reassign rider when booking is in % status.', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS NOT DISTINCT FROM p_rider_id THEN
    RAISE EXCEPTION '[CONFLICT] Rider is already assigned to this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.user_id = v_booking.user_id THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A rider cannot be assigned to their own booking.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider_profile
  FROM public.profiles
  WHERE id = v_rider.user_id;

  IF NOT FOUND OR v_rider_profile.account_status <> 'active' THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Target rider account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Target rider is not approved for dispatch.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = p_rider_id
      AND b.id <> p_booking_id
      AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  ) THEN
    RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Target rider is already assigned to another active booking.'
      USING ERRCODE = 'P0001';
  END IF;

  v_is_reassignment := (v_prev_rider_id IS NOT NULL);

  -- Reconcile online ride payments & rider ledger if online payment exists
  IF v_booking.ride_payment_status = 'captured' THEN
    SELECT *
    INTO v_captured_payment
    FROM public.ride_payments
    WHERE booking_id = p_booking_id
      AND status = 'captured'
    FOR UPDATE;

    IF FOUND AND v_captured_payment.rider_id IS DISTINCT FROM p_rider_id THEN
      PERFORM set_config('app.bypass_column_guard', 'on', true);

      IF v_captured_payment.rider_id IS NOT NULL THEN
        IF v_prev_rider.id IS NULL OR v_prev_rider.id <> v_captured_payment.rider_id THEN
          SELECT * INTO v_prev_rider FROM public.riders WHERE id = v_captured_payment.rider_id FOR UPDATE;
        END IF;

        IF v_prev_rider.online_earnings_payable_paise < v_captured_payment.rider_net_amount_paise THEN
          RAISE EXCEPTION '[CONFLICT] Cannot reassign booking because captured online earnings were already settled to the previous rider.'
            USING ERRCODE = 'P0001';
        END IF;

        UPDATE public.riders
        SET online_earnings_payable_paise = online_earnings_payable_paise - v_captured_payment.rider_net_amount_paise
        WHERE id = v_prev_rider.id;

        INSERT INTO public.rider_commission_ledger (
          rider_id,
          booking_id,
          entry_type,
          commission_delta_paise,
          rider_net_earnings_delta_paise,
          unpaid_cash_rides_delta,
          commission_due_after_paise,
          unpaid_cash_rides_after,
          notes,
          created_by
        )
        VALUES (
          v_prev_rider.id,
          p_booking_id,
          'admin_adjustment',
          0,
          -v_captured_payment.rider_net_amount_paise,
          0,
          v_prev_rider.commission_due_paise,
          v_prev_rider.unpaid_cash_rides_count,
          'Transferred online ride net earnings out upon admin rider reassignment',
          v_actor_id
        );
      END IF;

      UPDATE public.riders
      SET online_earnings_payable_paise = online_earnings_payable_paise + v_captured_payment.rider_net_amount_paise
      WHERE id = p_rider_id;

      INSERT INTO public.rider_commission_ledger (
        rider_id,
        booking_id,
        entry_type,
        commission_delta_paise,
        rider_net_earnings_delta_paise,
        unpaid_cash_rides_delta,
        commission_due_after_paise,
        unpaid_cash_rides_after,
        notes,
        created_by
      )
      VALUES (
        p_rider_id,
        p_booking_id,
        'admin_adjustment',
        0,
        v_captured_payment.rider_net_amount_paise,
        0,
        v_rider.commission_due_paise,
        v_rider.unpaid_cash_rides_count,
        'Credited online ride net earnings upon admin rider reassignment',
        v_actor_id
      );

      UPDATE public.ride_payments
      SET rider_id = p_rider_id
      WHERE id = v_captured_payment.id;
    END IF;
  END IF;

  -- Keep in-flight online payment orders aligned with the newly assigned rider
  UPDATE public.ride_payments
  SET rider_id = p_rider_id
  WHERE booking_id = p_booking_id
    AND status IN ('created', 'authorized');

  UPDATE public.booking_offers
  SET
    status = 'superseded',
    responded_at = now()
  WHERE booking_id = p_booking_id
    AND status = 'pending';

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  BEGIN
    UPDATE public.bookings
    SET
      assigned_rider_id = p_rider_id,
      status = 'accepted',
      dispatch_mode = 'manual_admin',
      accepted_at = now(),
      arrived_at = NULL
    WHERE id = p_booking_id
    RETURNING * INTO v_updated_booking;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'idx_bookings_one_active_per_user' THEN
        RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] User already has another active ambulance booking.'
          USING ERRCODE = 'P0001';
      END IF;
      IF v_constraint = 'idx_bookings_one_active_per_rider' THEN
        RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Target rider is already assigned to another active booking.'
          USING ERRCODE = 'P0001';
      END IF;
      RAISE;
  END;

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
    CASE
      WHEN v_is_reassignment THEN 'admin_reassigned_rider'
      ELSE 'admin_assigned_rider'
    END,
    v_booking.status,
    'accepted',
    v_actor_id,
    'admin',
    jsonb_build_object(
      'previous_rider_id', v_prev_rider_id,
      'new_rider_id', p_rider_id,
      'reason', v_clean_reason
    )
  );

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := CASE
      WHEN v_is_reassignment THEN 'booking.reassigned'
      ELSE 'booking.manual_assigned'
    END,
    p_entity_type := 'booking',
    p_entity_id := p_booking_id,
    p_before_state := jsonb_build_object(
      'status', v_booking.status,
      'assigned_rider_id', v_prev_rider_id,
      'dispatch_mode', v_booking.dispatch_mode,
      'arrived_at', v_booking.arrived_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_booking.status,
      'assigned_rider_id', v_updated_booking.assigned_rider_id,
      'dispatch_mode', v_updated_booking.dispatch_mode,
      'arrived_at', v_updated_booking.arrived_at
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'previous_rider_id', v_prev_rider_id,
    'new_rider_id', p_rider_id,
    'is_reassignment', v_is_reassignment
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assign_or_reassign_rider(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_or_reassign_rider(uuid, uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Update public.settle_ride_payment_capture(...) (service_role ONLY)
--    - Consistent lock order: bookings -> riders -> ride_payments
--    - Prefer current booking.assigned_rider_id over stale order rider_id
--    - Do NOT credit rider net earnings if booking was cancelled/expired
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_ride_payment_capture(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise integer,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_order_id text;
  v_payment_id text;
  v_lookup_booking_id uuid;
  v_lookup_rider_id uuid;
  v_payment public.ride_payments%ROWTYPE;
  v_updated_payment public.ride_payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_rider_id uuid;
  v_rider public.riders%ROWTYPE;
  v_is_cancelled boolean := false;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');

  IF v_order_id IS NULL OR v_payment_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID, payment ID, and positive amount are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT rp.booking_id, rp.rider_id
  INTO v_lookup_booking_id, v_lookup_rider_id
  FROM public.ride_payments rp
  WHERE rp.razorpay_order_id = v_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ride payment order not found.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock bookings FIRST to maintain global lock order: bookings -> riders -> ride_payments
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_lookup_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_is_cancelled := (v_booking.status IN (
    'cancelled_by_user',
    'cancelled_by_rider',
    'cancelled_by_admin',
    'expired',
    'no_rider_available'
  ));

  v_rider_id := CASE
    WHEN v_is_cancelled THEN NULL
    ELSE COALESCE(v_booking.assigned_rider_id, v_lookup_rider_id)
  END;

  IF v_rider_id IS NOT NULL THEN
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = v_rider_id
    FOR UPDATE;
  END IF;

  SELECT *
  INTO v_payment
  FROM public.ride_payments
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF v_payment.status = 'captured' THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'ride_payment', to_jsonb(v_payment),
      'booking_id', v_payment.booking_id
    );
  END IF;

  IF p_amount_paise IS DISTINCT FROM v_payment.gross_amount_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Captured amount does not match expected ride payment amount.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ride_payments
  SET
    status = 'captured',
    razorpay_payment_id = v_payment_id,
    rider_id = CASE
      WHEN v_is_cancelled THEN v_payment.rider_id
      ELSE COALESCE(v_rider_id, rider_id)
    END,
    paid_at = now(),
    failure_reason = NULL,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_payment.id
  RETURNING * INTO v_updated_payment;

  UPDATE public.bookings
  SET
    ride_payment_status = 'captured',
    commission_amount_paise = CASE
      WHEN v_is_cancelled THEN commission_amount_paise
      ELSE v_payment.commission_amount_paise
    END,
    commission_settled = NOT v_is_cancelled
  WHERE id = v_booking.id;

  IF v_is_cancelled THEN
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
      'payment_captured_after_cancel',
      v_booking.status,
      v_booking.status,
      NULL,
      'system',
      jsonb_build_object(
        'razorpay_order_id', v_order_id,
        'razorpay_payment_id', v_payment_id,
        'gross_amount_paise', v_payment.gross_amount_paise
      )
    );
  ELSIF v_rider_id IS NOT NULL AND v_rider.id IS NOT NULL THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);

    UPDATE public.riders
    SET
      online_earnings_payable_paise = online_earnings_payable_paise + v_payment.rider_net_amount_paise
    WHERE id = v_rider.id
    RETURNING * INTO v_rider;

    INSERT INTO public.rider_commission_ledger (
      rider_id,
      booking_id,
      entry_type,
      commission_delta_paise,
      rider_net_earnings_delta_paise,
      unpaid_cash_rides_delta,
      commission_due_after_paise,
      unpaid_cash_rides_after,
      notes
    )
    VALUES (
      v_rider.id,
      v_payment.booking_id,
      'online_ride_commission',
      0,
      v_payment.rider_net_amount_paise,
      0,
      v_rider.commission_due_paise,
      v_rider.unpaid_cash_rides_count,
      'Online ride payment captured; NGO commission deducted at source'
    );
  END IF;

  RETURN jsonb_build_object(
    'already_processed', false,
    'ride_payment', to_jsonb(v_updated_payment),
    'booking_id', v_payment.booking_id,
    'cancelled_before_capture', v_is_cancelled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 9. Ensure pg_cron job visibility (warn clearly if unavailable/unscheduled)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_pg_cron boolean := false;
  v_job_exists boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron'
  ) INTO v_has_pg_cron;

  IF NOT v_has_pg_cron THEN
    RAISE WARNING 'pg_cron is not available in pg_available_extensions; automatic offer expiry relies on scheduled invocation of process_expired_booking_offers().';
    RETURN;
  END IF;

  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Could not enable pg_cron extension (%): verify automatic offer expiry scheduling.', SQLERRM;
    RETURN;
  END;

  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING 'cron.job table is not accessible; verify automatic offer expiry scheduling.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'dhairya-expire-booking-offers'
  ) INTO v_job_exists;

  IF NOT v_job_exists THEN
    BEGIN
      PERFORM cron.schedule(
        'dhairya-expire-booking-offers',
        '30 seconds',
        'SELECT public.process_expired_booking_offers();'
      );
    EXCEPTION WHEN OTHERS THEN
      BEGIN
        PERFORM cron.schedule(
          'dhairya-expire-booking-offers',
          '* * * * *',
          'SELECT public.process_expired_booking_offers();'
        );
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Could not schedule dhairya-expire-booking-offers (%).', SQLERRM;
      END;
    END;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 10. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 6 Hardening Migration RLS completeness verified across all % public tables.', v_table_count;
END $$;
