-- ============================================================================
-- Phase 17, Migration 3 (Task 17.2): Atomic `confirm_selected_booking` RPC
-- and `get_my_requests` Booking Link Update
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.confirm_selected_booking(...)
--    Atomically confirms one accepted driver response and free slot into a
--    scheduled V2 booking, locking resources in deterministic order:
--      ambulance_requests -> request_recipients -> driver_responses ->
--      riders -> ambulances -> booking_schedule_blocks
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_selected_booking(
  p_request_id uuid,
  p_response_id uuid,
  p_start_at timestamptz,
  p_payment_method public.ride_payment_method DEFAULT 'cash',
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
  v_req public.ambulance_requests%ROWTYPE;
  v_resp_lookup record;
  v_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_amb public.ambulances%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_request_hash text;
  v_idem_row record;
  v_slot record;
  v_occupied_range tstzrange;
  v_agreed_fare_paise integer;
  v_commission_rate_bps integer;
  v_commission_amount_paise integer;
  v_booking_code text;
  v_attempt integer := 0;
  v_constraint text;
  v_booking public.bookings%ROWTYPE;
  v_sibling record;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
  v_reminder_offsets integer[] := ARRAY[1440, 60];
  v_offset integer;
  v_reminder_due timestamptz;
  v_start_ist text;
  v_booking_json jsonb;
  v_result jsonb;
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

  IF p_request_id IS NULL
     OR p_response_id IS NULL
     OR p_start_at IS NULL
     OR p_payment_method IS NULL
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] request_id, response_id, start_at, and payment_method are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock order step 1: ambulance_requests
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the request owner can confirm a booking for this request.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Replay idempotency key BEFORE checking REQUEST_CLOSED so retries on a
  -- committed confirmation return the original booking deterministically.
  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'request_id', p_request_id,
            'response_id', p_response_id,
            'start_at', p_start_at,
            'payment_method', p_payment_method
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'confirm_selected_booking'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'confirm_selected_booking'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different confirmation payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  -- Enforce request open state and deadline synchronously.
  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request deadline has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('confirmed', 'cancelled', 'no_drivers_available') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request in status % cannot be confirmed.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  -- Inspect target response before acquiring downstream locks.
  SELECT dr.id, dr.request_id, dr.rider_id, dr.ambulance_id
  INTO v_resp_lookup
  FROM public.driver_responses dr
  WHERE dr.id = p_response_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver response not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp_lookup.request_id <> p_request_id THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver response does not belong to this request.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock order steps 2..6:
  -- request_recipients -> driver_responses -> riders -> ambulances -> booking_schedule_blocks
  PERFORM 1
  FROM public.request_recipients rr
  WHERE rr.request_id = p_request_id
  ORDER BY rr.id ASC
  FOR UPDATE;

  PERFORM 1
  FROM public.driver_responses dr
  WHERE dr.request_id = p_request_id
  ORDER BY dr.id ASC
  FOR UPDATE;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = p_response_id;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_resp.rider_id
  FOR UPDATE;

  SELECT *
  INTO v_amb
  FROM public.ambulances a
  WHERE a.id = v_resp.ambulance_id
  FOR UPDATE;

  PERFORM 1
  FROM public.booking_schedule_blocks bsb
  WHERE bsb.released_at IS NULL
    AND (
      bsb.rider_id = v_rider.id
      OR bsb.ambulance_id = v_amb.id
      OR bsb.user_id = v_user_id
    )
  ORDER BY bsb.id ASC
  FOR UPDATE;

  IF v_resp.status <> 'accepted' THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver response is no longer available for selection (%).', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.user_id = v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You cannot confirm a booking with your own driver account.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb.rider_id <> v_rider.id
     OR v_amb.is_primary <> true
     OR v_amb.review_status <> 'approved'
  THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Selected ambulance is no longer the driver''s approved primary vehicle.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_driver_v2_profile_eligible(v_rider.id, true)
     OR NOT EXISTS (
       SELECT 1
       FROM public.driver_service_locations dsl
       JOIN public.service_cities sc ON sc.id = dsl.city_id
       WHERE dsl.rider_id = v_rider.id
         AND dsl.city_id = v_req.city_id
         AND dsl.approval_status = 'approved'
         AND dsl.is_active = true
         AND sc.is_active = true
     )
  THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver is no longer eligible for this request.'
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

  -- Recalculate valid grid-aligned slots against current committed state.
  SELECT s.start_at, s.expected_end_at, s.occupied_until
  INTO v_slot
  FROM private.compute_driver_available_slots(
    v_rider.id,
    v_req.distance_metres,
    NULL,
    NULL,
    NULL,
    v_now
  ) AS s
  WHERE s.start_at = p_start_at
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[SLOT_UNAVAILABLE] Selected start time is no longer available. Please pick another slot.'
      USING ERRCODE = 'P0001';
  END IF;

  v_occupied_range := tstzrange(v_slot.start_at, v_slot.occupied_until, '[)');

  IF EXISTS (
    SELECT 1
    FROM public.booking_schedule_blocks bsb
    WHERE bsb.user_id = v_user_id
      AND bsb.released_at IS NULL
      AND bsb.occupied_range && v_occupied_range
  ) THEN
    RAISE EXCEPTION '[SLOT_UNAVAILABLE] You already have another scheduled booking overlapping this time.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Freeze agreed fare and commission from the accepted response and current settings.
  v_agreed_fare_paise := v_resp.estimated_fare_paise;
  v_commission_rate_bps := v_settings.commission_rate_bps;
  v_commission_amount_paise := round((v_agreed_fare_paise::numeric * v_commission_rate_bps::numeric) / 10000.0)::integer;

  -- Transition winning response, close siblings, and confirm request.
  UPDATE public.driver_responses
  SET status = 'selected'
  WHERE id = v_resp.id;

  FOR v_sibling IN
    SELECT
      dr.id AS response_id,
      dr.recipient_id,
      dr.rider_id,
      r.user_id AS driver_user_id,
      dr.status AS old_status
    FROM public.driver_responses dr
    JOIN public.riders r ON r.id = dr.rider_id
    WHERE dr.request_id = p_request_id
      AND dr.id <> v_resp.id
      AND dr.status IN ('pending', 'accepted')
    ORDER BY dr.id ASC
  LOOP
    UPDATE public.driver_responses
    SET status = CASE
      WHEN v_sibling.old_status = 'accepted' THEN 'not_selected'::public.v2_response_status
      ELSE 'expired'::public.v2_response_status
    END
    WHERE id = v_sibling.response_id;

    INSERT INTO public.booking_events (
      request_id,
      response_id,
      event_type,
      response_from_status,
      response_to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      p_request_id,
      v_sibling.response_id,
      CASE
        WHEN v_sibling.old_status = 'accepted' THEN 'response_not_selected'
        ELSE 'response_expired'
      END,
      v_sibling.old_status,
      CASE
        WHEN v_sibling.old_status = 'accepted' THEN 'not_selected'::public.v2_response_status
        ELSE 'expired'::public.v2_response_status
      END,
      v_user_id,
      'system',
      jsonb_build_object('reason', 'request_confirmed_with_another_driver')
    );

    -- Close sibling inbox without exposing the winner's identity or booking ID.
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
      booking_id,
      channel,
      schedule_revision,
      reminder_offset_minutes,
      due_at,
      delivery_state
    )
    VALUES (
      v_sibling.driver_user_id,
      'v2_request_closed',
      'Request Closed',
      'This ambulance request has been closed.',
      jsonb_build_object(
        'type', 'v2_request_closed',
        'request_id', p_request_id,
        'recipient_id', v_sibling.recipient_id
      ),
      'pending',
      'not_applicable',
      p_request_id,
      v_sibling.recipient_id,
      NULL,
      'fcm',
      0,
      -1,
      v_now,
      'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_notif_id;

    IF v_notif_id IS NOT NULL THEN
      v_intent_ids := array_append(v_intent_ids, v_notif_id);
    END IF;
  END LOOP;

  UPDATE public.ambulance_requests
  SET status = 'confirmed'
  WHERE id = p_request_id;

  -- Insert scheduled V2 booking row.
  LOOP
    v_attempt := v_attempt + 1;
    v_booking_code := 'DF-'
      || to_char(v_now AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD')
      || '-'
      || upper(substring(encode(extensions.gen_random_bytes(4), 'hex') from 1 for 6));

    BEGIN
      INSERT INTO public.bookings (
        booking_code,
        user_id,
        assigned_rider_id,
        status,
        dispatch_mode,
        payment_method,
        pickup_location,
        pickup_lat,
        pickup_lng,
        pickup_address,
        destination_location,
        destination_lat,
        destination_lng,
        destination_address,
        estimated_distance_meters,
        per_km_rate_paise_snapshot,
        base_fare_paise_snapshot,
        estimated_fare_paise,
        agreed_fare_paise,
        commission_rate_bps_snapshot,
        commission_amount_paise,
        commission_settled,
        accepted_at,
        request_id,
        selected_response_id,
        ambulance_id,
        city_id,
        scheduled_start_at,
        expected_end_at,
        schedule_revision
      )
      VALUES (
        v_booking_code,
        v_req.user_id,
        v_rider.id,
        'confirmed',
        'user_selected',
        p_payment_method,
        v_req.pickup_location,
        v_req.pickup_lat,
        v_req.pickup_lng,
        v_req.pickup_address,
        v_req.destination_location,
        v_req.destination_lat,
        v_req.destination_lng,
        v_req.destination_address,
        v_req.distance_metres,
        v_resp.rate_paise_per_km,
        0,
        v_resp.estimated_fare_paise,
        v_agreed_fare_paise,
        v_commission_rate_bps,
        v_commission_amount_paise,
        false,
        v_resp.responded_at,
        v_req.id,
        v_resp.id,
        v_amb.id,
        v_req.city_id,
        v_slot.start_at,
        v_slot.expected_end_at,
        1
      )
      RETURNING * INTO v_booking;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
        IF v_constraint IN ('idx_bookings_v2_one_per_request', 'idx_bookings_v2_one_per_response') THEN
          RAISE EXCEPTION '[REQUEST_CLOSED] A booking has already been confirmed for this request.'
            USING ERRCODE = 'P0001';
        END IF;
        IF v_attempt >= 3 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  -- Reserve schedule block atomically; map temporal overlap exclusion to SLOT_UNAVAILABLE.
  BEGIN
    INSERT INTO public.booking_schedule_blocks (
      booking_id,
      rider_id,
      ambulance_id,
      user_id,
      occupied_range
    )
    VALUES (
      v_booking.id,
      v_rider.id,
      v_amb.id,
      v_req.user_id,
      v_occupied_range
    );
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION '[SLOT_UNAVAILABLE] Selected start time is no longer available.'
        USING ERRCODE = 'P0001';
  END;

  -- Append booking & request confirmation audit events.
  INSERT INTO public.booking_events (
    booking_id,
    request_id,
    response_id,
    event_type,
    from_status,
    to_status,
    request_from_status,
    request_to_status,
    response_from_status,
    response_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_booking.id,
    v_req.id,
    v_resp.id,
    'booking_confirmed',
    NULL,
    'confirmed',
    'collecting',
    'confirmed',
    'accepted',
    'selected',
    v_user_id,
    'user',
    jsonb_build_object(
      'booking_code', v_booking.booking_code,
      'rider_id', v_rider.id,
      'ambulance_id', v_amb.id,
      'scheduled_start_at', v_slot.start_at,
      'expected_end_at', v_slot.expected_end_at,
      'schedule_revision', 1,
      'agreed_fare_paise', v_agreed_fare_paise,
      'payment_method', p_payment_method
    )
  );

  -- Supersede obsolete invitation & response-accepted intents for this request.
  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'request_confirmed')
  WHERE request_id = p_request_id
    AND type IN ('v2_ambulance_request', 'v2_response_accepted')
    AND delivery_state IN ('pending', 'retry_scheduled');

  v_start_ist := private.format_ts_in_timezone(v_slot.start_at, v_settings.calendar_timezone);

  -- Enqueue confirmation notice to requesting user.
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
    booking_id,
    channel,
    schedule_revision,
    reminder_offset_minutes,
    due_at,
    delivery_state
  )
  VALUES (
    v_req.user_id,
    'v2_booking_confirmed',
    'Ambulance Booking Confirmed',
    format('Booking %s confirmed for %s.', v_booking.booking_code, v_start_ist),
    jsonb_build_object(
      'type', 'v2_booking_confirmed',
      'booking_id', v_booking.id,
      'booking_code', v_booking.booking_code,
      'scheduled_start_at', v_start_ist,
      'schedule_revision', 1
    ),
    'pending',
    'not_applicable',
    v_req.id,
    NULL,
    v_booking.id,
    'fcm',
    1,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  -- Enqueue confirmation notice ONLY to the selected driver.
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
    booking_id,
    channel,
    schedule_revision,
    reminder_offset_minutes,
    due_at,
    delivery_state
  )
  VALUES (
    v_rider.user_id,
    'v2_booking_confirmed',
    'Scheduled Booking Assigned',
    format('Booking %s confirmed for %s.', v_booking.booking_code, v_start_ist),
    jsonb_build_object(
      'type', 'v2_booking_confirmed',
      'booking_id', v_booking.id,
      'booking_code', v_booking.booking_code,
      'scheduled_start_at', v_start_ist,
      'schedule_revision', 1
    ),
    'pending',
    'not_applicable',
    v_req.id,
    v_resp.recipient_id,
    v_booking.id,
    'fcm',
    1,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  -- Enqueue future 24h (1440m) and 1h (60m) reminders for both parties,
  -- skipping any trigger offset that has already elapsed.
  FOREACH v_offset IN ARRAY v_reminder_offsets LOOP
    v_reminder_due := v_slot.start_at - make_interval(mins => v_offset);
    IF v_reminder_due > v_now THEN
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
        booking_id,
        channel,
        schedule_revision,
        reminder_offset_minutes,
        due_at,
        delivery_state
      )
      VALUES (
        v_req.user_id,
        'v2_booking_reminder',
        'Upcoming Ambulance Booking',
        format('Reminder: Booking %s is scheduled for %s.', v_booking.booking_code, v_start_ist),
        jsonb_build_object(
          'type', 'v2_booking_reminder',
          'booking_id', v_booking.id,
          'booking_code', v_booking.booking_code,
          'scheduled_start_at', v_start_ist,
          'schedule_revision', 1,
          'reminder_offset_minutes', v_offset
        ),
        'pending',
        'not_applicable',
        v_req.id,
        NULL,
        v_booking.id,
        'fcm',
        1,
        v_offset,
        v_reminder_due,
        'pending'
      )
      ON CONFLICT DO NOTHING;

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
        booking_id,
        channel,
        schedule_revision,
        reminder_offset_minutes,
        due_at,
        delivery_state
      )
      VALUES (
        v_rider.user_id,
        'v2_booking_reminder',
        'Upcoming Scheduled Pickup',
        format('Reminder: Scheduled pickup %s at %s.', v_booking.booking_code, v_start_ist),
        jsonb_build_object(
          'type', 'v2_booking_reminder',
          'booking_id', v_booking.id,
          'booking_code', v_booking.booking_code,
          'scheduled_start_at', v_start_ist,
          'schedule_revision', 1,
          'reminder_offset_minutes', v_offset
        ),
        'pending',
        'not_applicable',
        v_req.id,
        v_resp.recipient_id,
        v_booking.id,
        'fcm',
        1,
        v_offset,
        v_reminder_due,
        'pending'
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  v_booking_json := jsonb_build_object(
    'contract_version', 'v2',
    'id', v_booking.id,
    'booking_code', v_booking.booking_code,
    'user_id', v_booking.user_id,
    'assigned_rider_id', v_booking.assigned_rider_id,
    'request_id', v_booking.request_id,
    'selected_response_id', v_booking.selected_response_id,
    'ambulance_id', v_booking.ambulance_id,
    'city_id', v_booking.city_id,
    'dispatch_mode', v_booking.dispatch_mode,
    'status', v_booking.status,
    'payment_method', v_booking.payment_method,
    'ride_payment_status', v_booking.ride_payment_status,
    'scheduled_start_at', private.format_ts_in_timezone(v_booking.scheduled_start_at, v_settings.calendar_timezone),
    'expected_end_at', private.format_ts_in_timezone(v_booking.expected_end_at, v_settings.calendar_timezone),
    'schedule_revision', v_booking.schedule_revision,
    'estimated_distance_meters', v_booking.estimated_distance_meters,
    'estimated_fare_paise', v_booking.estimated_fare_paise,
    'agreed_fare_paise', v_booking.agreed_fare_paise,
    'commission_rate_bps_snapshot', v_booking.commission_rate_bps_snapshot,
    'commission_amount_paise', v_booking.commission_amount_paise,
    'commission_settled', v_booking.commission_settled,
    'created_at', v_booking.created_at,
    'updated_at', v_booking.updated_at
  );

  v_result := jsonb_build_object(
    'booking', v_booking_json,
    'request_status', 'confirmed',
    'selected_response_id', v_resp.id,
    'notification_intent_ids', to_jsonb(v_intent_ids)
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
      'confirm_selected_booking',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_selected_booking(uuid, uuid, timestamptz, public.ride_payment_method, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_selected_booking(uuid, uuid, timestamptz, public.ride_payment_method, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Update `public.get_my_requests` to Include Linked `booking_id`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_requests(
  p_status public.v2_request_status DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_emergency_phone text;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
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

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT s.emergency_phone
  INTO v_emergency_phone
  FROM public.service_settings s
  WHERE s.id = 1;

  WITH scoped AS (
    SELECT
      ar.id,
      ar.user_id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_lat,
      ar.pickup_lng,
      ar.pickup_address,
      ar.pickup_coarse_label,
      ar.destination_lat,
      ar.destination_lng,
      ar.destination_address,
      ar.destination_coarse_label,
      ar.distance_metres,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      b.id AS booking_id,
      (
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = ar.id
      ) AS recipient_count,
      (
        SELECT count(*)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = ar.id
          AND (
            dr.status = 'selected'
            OR (dr.status = 'accepted' AND (ar.status <> 'collecting' OR ar.expires_at > v_now))
          )
      ) AS accepted_count
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    LEFT JOIN public.bookings b ON b.request_id = ar.id
    WHERE ar.user_id = v_user_id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_status = p_status
  )
  SELECT count(*)::integer
  INTO v_total
  FROM filtered;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  WITH scoped AS (
    SELECT
      ar.id,
      ar.user_id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_lat,
      ar.pickup_lng,
      ar.pickup_address,
      ar.pickup_coarse_label,
      ar.destination_lat,
      ar.destination_lng,
      ar.destination_address,
      ar.destination_coarse_label,
      ar.distance_metres,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      b.id AS booking_id,
      (
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = ar.id
      ) AS recipient_count,
      (
        SELECT count(*)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = ar.id
          AND (
            dr.status = 'selected'
            OR (dr.status = 'accepted' AND (ar.status <> 'collecting' OR ar.expires_at > v_now))
          )
      ) AS accepted_count
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    LEFT JOIN public.bookings b ON b.request_id = ar.id
    WHERE ar.user_id = v_user_id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_status = p_status
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY created_at DESC, id DESC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'contract_version', 'v2',
        'id', p.id,
        'user_id', p.user_id,
        'city_id', p.city_id,
        'city_code', p.city_code,
        'city_label', p.city_label,
        'pickup_lat', p.pickup_lat,
        'pickup_lng', p.pickup_lng,
        'pickup_address', p.pickup_address,
        'pickup_coarse_label', p.pickup_coarse_label,
        'destination_lat', p.destination_lat,
        'destination_lng', p.destination_lng,
        'destination_address', p.destination_address,
        'destination_coarse_label', p.destination_coarse_label,
        'distance_metres', p.distance_metres,
        'status', p.effective_status,
        'expires_at', p.expires_at,
        'cancelled_at', p.cancelled_at,
        'cancellation_reason', p.cancellation_reason,
        'recipient_count', p.recipient_count,
        'accepted_count', p.accepted_count,
        'booking_id', p.booking_id,
        'emergency_phone', v_emergency_phone,
        'created_at', p.created_at,
        'updated_at', p.updated_at
      )
      ORDER BY p.created_at DESC, p.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM paged p;

  RETURN jsonb_build_object(
    'items', v_items,
    'pagination', jsonb_build_object(
      'page', p_page,
      'page_size', p_page_size,
      'total', v_total,
      'total_pages', v_total_pages
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 17 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
