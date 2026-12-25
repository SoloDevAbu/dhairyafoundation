-- ============================================================================
-- Phase 18, Migration 1 (Task 18.1): Reminder Validity, `start_pickup`,
-- V2 `transition_ride_status` with Late-Overrun Detection, and Scoped Live
-- Location Tracking (`auth_can_view_rider_location`, `get_live_location`,
-- `get_active_ride_tracking`, `upsert_rider_location`)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update `public.claim_due_notification_intents(...)`
--    Skip/supersede elapsed reminders (past scheduled_start_at), superseded
--    revisions, and obsolete status/overlap intents while delivering active ones.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_due_notification_intents(
  p_batch_size integer DEFAULT 50,
  p_request_id uuid DEFAULT NULL,
  p_notification_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_items jsonb := '[]'::jsonb;
  v_claimed record;
  v_is_valid boolean;
  v_invalid_reason text;
  v_req public.ambulance_requests%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_tokens text[];
BEGIN
  IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_batch_size must be an integer between 1 and 100.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_claimed IN
    WITH candidates AS (
      SELECT n.id
      FROM public.notifications n
      WHERE (n.request_id IS NOT NULL OR n.booking_id IS NOT NULL)
        AND n.channel = 'fcm'
        AND (
          (n.delivery_state = 'pending' AND n.due_at <= v_now)
          OR (
            n.delivery_state = 'retry_scheduled'
            AND COALESCE(n.next_retry_at, n.due_at) <= v_now
          )
          OR (
            n.delivery_state = 'processing'
            AND n.last_attempted_at IS NOT NULL
            AND n.last_attempted_at <= v_now - interval '2 minutes'
          )
        )
        AND (p_request_id IS NULL OR n.request_id = p_request_id)
        AND (p_notification_ids IS NULL OR n.id = ANY (p_notification_ids))
      ORDER BY COALESCE(n.next_retry_at, n.due_at) ASC, n.created_at ASC, n.id ASC
      LIMIT p_batch_size
      FOR UPDATE SKIP LOCKED
    )
    UPDATE public.notifications n
    SET
      delivery_state = 'processing',
      last_attempted_at = v_now
    FROM candidates c
    WHERE n.id = c.id
    RETURNING n.*
  LOOP
    v_is_valid := true;
    v_invalid_reason := NULL;

    SELECT *
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_claimed.user_id;

    IF NOT FOUND OR v_profile.account_status <> 'active' THEN
      v_is_valid := false;
      v_invalid_reason := 'recipient_account_inactive';
    END IF;

    IF v_is_valid AND v_claimed.type = 'v2_ambulance_request' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_found';
      ELSIF v_req.status <> 'collecting' THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_collecting:' || v_req.status::text;
      ELSIF v_req.expires_at <= v_now THEN
        v_is_valid := false;
        v_invalid_reason := 'request_expired';
      END IF;

      IF v_is_valid AND v_claimed.recipient_id IS NOT NULL THEN
        SELECT *
        INTO v_resp
        FROM public.driver_responses dr
        WHERE dr.recipient_id = v_claimed.recipient_id;

        IF NOT FOUND OR v_resp.status <> 'pending' THEN
          v_is_valid := false;
          v_invalid_reason := 'response_not_pending';
        ELSE
          SELECT *
          INTO v_rider
          FROM public.riders r
          WHERE r.id = v_resp.rider_id;

          IF NOT FOUND
             OR v_rider.approval_status <> 'approved'
             OR v_rider.requests_enabled = false
             OR v_rider.is_dues_blocked = true
          THEN
            v_is_valid := false;
            v_invalid_reason := 'driver_no_longer_eligible';
          END IF;
        END IF;
      END IF;
    ELSIF v_is_valid AND v_claimed.type = 'v2_request_closed' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND OR v_req.status <> 'confirmed' THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_confirmed';
      END IF;
    ELSIF v_is_valid AND v_claimed.booking_id IS NOT NULL THEN
      SELECT *
      INTO v_booking
      FROM public.bookings b
      WHERE b.id = v_claimed.booking_id;

      IF NOT FOUND THEN
        v_is_valid := false;
        v_invalid_reason := 'booking_not_found';
      ELSIF v_claimed.type IN ('v2_booking_confirmed', 'v2_booking_rescheduled', 'v2_booking_reminder') THEN
        IF v_booking.status <> 'confirmed' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_confirmed:' || v_booking.status::text;
        ELSIF v_claimed.schedule_revision <> v_booking.schedule_revision THEN
          v_is_valid := false;
          v_invalid_reason := 'stale_schedule_revision';
        ELSIF v_claimed.type = 'v2_booking_reminder'
              AND v_booking.scheduled_start_at IS NOT NULL
              AND v_booking.scheduled_start_at <= v_now
        THEN
          v_is_valid := false;
          v_invalid_reason := 'reminder_pickup_elapsed';
        END IF;
      ELSIF v_claimed.type = 'v2_booking_cancelled' THEN
        IF v_booking.status <> 'cancelled' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_cancelled:' || v_booking.status::text;
        END IF;
      ELSIF v_claimed.type IN (
        'v2_booking_status',
        'v2_booking_arrived_at_pickup',
        'v2_booking_in_progress',
        'v2_booking_completed'
      ) THEN
        IF v_booking.status IN ('cancelled', 'no_show') THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_terminated:' || v_booking.status::text;
        ELSIF v_claimed.schedule_revision <> v_booking.schedule_revision THEN
          v_is_valid := false;
          v_invalid_reason := 'stale_schedule_revision';
        END IF;
      ELSIF v_claimed.type = 'v2_late_completion_overlap' THEN
        IF v_booking.status <> 'confirmed' THEN
          v_is_valid := false;
          v_invalid_reason := 'affected_booking_not_confirmed:' || v_booking.status::text;
        END IF;
      END IF;
    END IF;

    IF v_is_valid THEN
      SELECT COALESCE(
        array_agg(dt.fcm_token ORDER BY dt.last_seen_at DESC, dt.id ASC),
        ARRAY[]::text[]
      )
      INTO v_tokens
      FROM public.device_tokens dt
      WHERE dt.user_id = v_claimed.user_id
        AND dt.is_active = true;
    ELSE
      v_tokens := ARRAY[]::text[];
    END IF;

    v_items := v_items || jsonb_build_object(
      'id', v_claimed.id,
      'user_id', v_claimed.user_id,
      'type', v_claimed.type,
      'title', v_claimed.title,
      'body', v_claimed.body,
      'data', v_claimed.data,
      'request_id', v_claimed.request_id,
      'recipient_id', v_claimed.recipient_id,
      'booking_id', v_claimed.booking_id,
      'schedule_revision', v_claimed.schedule_revision,
      'reminder_offset_minutes', v_claimed.reminder_offset_minutes,
      'retry_count', v_claimed.retry_count,
      'is_still_valid', v_is_valid,
      'invalid_reason', v_invalid_reason,
      'active_fcm_tokens', to_jsonb(v_tokens)
    );
  END LOOP;

  RETURN v_items;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.start_pickup(p_booking_id, p_idempotency_key)
--    Assigned approved & active driver starts a confirmed V2 pickup within the
--    configured departure window. Allows fulfilling already-confirmed trips
--    even when `requests_enabled = false` or post-confirmation `is_dues_blocked = true`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_pickup(
  p_booking_id uuid,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_caller_rider public.riders%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_amb public.ambulances%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_request_hash text;
  v_idem_row record;
  v_earliest_departure_at timestamptz;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
  v_constraint text;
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

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Authorize approved driver BEFORE acquiring FOR UPDATE locks on bookings.
  SELECT *
  INTO v_caller_rider
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR v_caller_rider.approval_status <> 'approved' THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = p_booking_id
        AND b.user_id = v_user_id
    ) THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the assigned driver can start pickup.'
        USING ERRCODE = 'P0001';
    END IF;

    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved driver profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock order: bookings -> riders -> ambulances
  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS DISTINCT FROM v_caller_rider.id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the assigned driver can start pickup.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object('booking_id', p_booking_id)::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'start_pickup'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'start_pickup'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different start_pickup payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_booking.dispatch_mode <> 'user_selected' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] start_pickup is only supported for V2 scheduled bookings.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'confirmed' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot start pickup.', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_caller_rider.id
  FOR UPDATE;

  IF NOT FOUND OR v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved driver profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.ambulance_id IS NOT NULL THEN
    SELECT *
    INTO v_amb
    FROM public.ambulances a
    WHERE a.id = v_booking.ambulance_id
    FOR UPDATE;
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_earliest_departure_at := v_booking.scheduled_start_at
    - make_interval(mins => v_settings.earliest_pickup_departure_minutes);

  IF v_now < v_earliest_departure_at THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Pickup cannot start earlier than % minutes before scheduled start.',
      v_settings.earliest_pickup_departure_minutes
      USING ERRCODE = 'P0001';
  END IF;

  -- Enforce single concurrent live journey for driver, vehicle, and user.
  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id <> p_booking_id
      AND b.assigned_rider_id = v_rider.id
      AND b.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress', 'accepted')
  ) THEN
    RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Driver already has another active live journey.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.ambulance_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id <> p_booking_id
      AND b.ambulance_id = v_booking.ambulance_id
      AND b.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress')
  ) THEN
    RAISE EXCEPTION '[CONFLICT] Assigned ambulance is currently on another live journey.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.id <> p_booking_id
      AND b.user_id = v_booking.user_id
      AND b.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress', 'accepted', 'requested', 'offering')
  ) THEN
    RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] Booking user already has another active journey.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Require fresh GPS fix before transitioning to driver_en_route.
  IF NOT EXISTS (
    SELECT 1
    FROM public.rider_locations rl
    WHERE rl.rider_id = v_rider.id
      AND rl.updated_at >= v_now - make_interval(secs => v_settings.location_stale_seconds)
  ) THEN
    RAISE EXCEPTION '[RIDER_LOCATION_STALE] Fresh GPS location is required to start pickup.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  BEGIN
    UPDATE public.bookings
    SET status = 'driver_en_route'
    WHERE id = p_booking_id
    RETURNING * INTO v_updated_booking;
  EXCEPTION
    WHEN unique_violation THEN
      PERFORM set_config('app.skip_booking_status_event', 'off', true);
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'idx_bookings_live_journey_per_rider' THEN
        RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Driver already has another active live journey.'
          USING ERRCODE = 'P0001';
      ELSIF v_constraint = 'idx_bookings_live_journey_per_user' THEN
        RAISE EXCEPTION '[ACTIVE_BOOKING_EXISTS] Booking user already has another active journey.'
          USING ERRCODE = 'P0001';
      ELSE
        RAISE EXCEPTION '[CONFLICT] Another live journey conflicts with starting pickup.'
          USING ERRCODE = 'P0001';
      END IF;
  END;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  -- Supersede any remaining pre-departure confirmation/reschedule/reminder intents.
  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'pickup_started')
  WHERE booking_id = p_booking_id
    AND type IN ('v2_booking_confirmed', 'v2_booking_rescheduled', 'v2_booking_reminder')
    AND delivery_state IN ('pending', 'retry_scheduled');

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
    p_booking_id,
    v_booking.request_id,
    v_booking.selected_response_id,
    'status_changed',
    'confirmed',
    'driver_en_route',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_rider.id,
      'ambulance_id', v_booking.ambulance_id,
      'schedule_revision', v_booking.schedule_revision
    )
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
    booking_id,
    channel,
    schedule_revision,
    reminder_offset_minutes,
    due_at,
    delivery_state
  )
  VALUES (
    v_booking.user_id,
    'v2_booking_status',
    'Driver En Route',
    format('Your driver is on the way for booking %s.', v_updated_booking.booking_code),
    jsonb_build_object(
      'type', 'v2_booking_status',
      'booking_id', p_booking_id,
      'booking_code', v_updated_booking.booking_code,
      'status', 'driver_en_route',
      'schedule_revision', v_updated_booking.schedule_revision
    ),
    'pending',
    'not_applicable',
    v_booking.request_id,
    NULL,
    p_booking_id,
    'fcm',
    v_updated_booking.schedule_revision,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  v_result := jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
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
      'start_pickup',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.start_pickup(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_pickup(uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Extend `public.transition_ride_status(...)` for V2 `user_selected`
--    journeys, late overrun overlap detection, `requests_enabled` clearing on
--    dues block (preserving confirmed commitments), and durable V2 intents.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transition_ride_status(
  p_booking_id uuid,
  p_next_status public.booking_status,
  p_rider_reported_fare_paise integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_caller_rider_id uuid;
  v_caller_approval_status public.rider_approval_status;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_is_v2 boolean := false;
  v_allowed boolean := false;
  v_reported_fare integer;
  v_fare_mismatch boolean := false;
  v_commission_base integer := 0;
  v_commission_paise integer := 0;
  v_effective_commission_paise integer := 0;
  v_new_unpaid_rides integer := 0;
  v_new_due_paise bigint := 0;
  v_now_blocked boolean := false;
  v_commission_posted jsonb := NULL;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
  v_status_title text;
  v_status_body text;
  v_actual_effective_range tstzrange;
  v_overlap record;
  v_overlap_booking_ids uuid[] := ARRAY[]::uuid[];
  v_admin record;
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

  IF p_booking_id IS NULL
     OR p_next_status IS NULL
     OR p_next_status NOT IN ('arrived_at_pickup', 'in_progress', 'completed')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID and valid next ride status (arrived_at_pickup, in_progress, completed) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Authorize caller BEFORE acquiring any FOR UPDATE row lock on bookings
  SELECT r.id, r.approval_status
  INTO v_caller_rider_id, v_caller_approval_status
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR v_caller_approval_status <> 'approved' THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = p_booking_id
        AND b.user_id = v_user_id
    ) THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can update ride status.'
        USING ERRCODE = 'P0001';
    END IF;

    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict global lock acquisition order: bookings -> riders
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_caller_rider_id
  FOR UPDATE;

  IF NOT FOUND OR v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can update ride status.'
      USING ERRCODE = 'P0001';
  END IF;

  v_is_v2 := (v_booking.dispatch_mode = 'user_selected');

  IF v_is_v2 THEN
    v_allowed := (
      (v_booking.status = 'driver_en_route' AND p_next_status = 'arrived_at_pickup')
      OR (v_booking.status = 'arrived_at_pickup' AND p_next_status = 'in_progress')
      OR (v_booking.status = 'in_progress' AND p_next_status = 'completed')
    );
  ELSE
    v_allowed := (
      (v_booking.status = 'accepted' AND p_next_status = 'arrived_at_pickup')
      OR (v_booking.status = 'arrived_at_pickup' AND p_next_status = 'in_progress')
      OR (v_booking.status = 'in_progress' AND p_next_status = 'completed')
    );
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition ride status from % to %.', v_booking.status, p_next_status
      USING ERRCODE = 'P0001';
  END IF;

  -- Intermediate transitions: arrived_at_pickup, in_progress
  IF p_next_status IN ('arrived_at_pickup', 'in_progress') THEN
    IF p_rider_reported_fare_paise IS NOT NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Reported fare can only be submitted when completing a ride.'
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('app.skip_booking_status_event', 'on', true);

    UPDATE public.bookings
    SET status = p_next_status
    WHERE id = p_booking_id
    RETURNING * INTO v_updated_booking;

    PERFORM set_config('app.skip_booking_status_event', 'off', true);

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
      p_booking_id,
      v_booking.request_id,
      v_booking.selected_response_id,
      'status_changed',
      v_booking.status,
      p_next_status,
      v_user_id,
      'rider',
      jsonb_build_object(
        'rider_id', v_caller_rider_id
      )
    );

    IF v_is_v2 THEN
      IF p_next_status = 'arrived_at_pickup' THEN
        v_status_title := 'Ambulance Arrived';
        v_status_body := format('Your ambulance for booking %s has arrived at pickup.', v_updated_booking.booking_code);
      ELSE
        v_status_title := 'Journey In Progress';
        v_status_body := format('Your ambulance journey (%s) is now in progress.', v_updated_booking.booking_code);
      END IF;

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
        v_booking.user_id,
        'v2_booking_' || p_next_status::text,
        v_status_title,
        v_status_body,
        jsonb_build_object(
          'type', 'v2_booking_' || p_next_status::text,
          'booking_id', p_booking_id,
          'booking_code', v_updated_booking.booking_code,
          'status', p_next_status,
          'schedule_revision', v_updated_booking.schedule_revision
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        NULL,
        p_booking_id,
        'fcm',
        v_updated_booking.schedule_revision,
        -1,
        v_now,
        'pending'
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_notif_id;

      IF v_notif_id IS NOT NULL THEN
        v_intent_ids := array_append(v_intent_ids, v_notif_id);
      END IF;

      RETURN jsonb_build_object(
        'booking', to_jsonb(v_updated_booking),
        'commission_posted', NULL,
        'notification_intent_ids', to_jsonb(v_intent_ids)
      );
    END IF;

    RETURN jsonb_build_object(
      'booking', to_jsonb(v_updated_booking),
      'commission_posted', NULL
    );
  END IF;

  -- Completion transition: in_progress -> completed
  IF p_rider_reported_fare_paise IS NOT NULL AND p_rider_reported_fare_paise < 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider reported fare cannot be negative.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'cash' AND p_rider_reported_fare_paise IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider reported fare is required to complete a cash ride.'
      USING ERRCODE = 'P0001';
  END IF;

  v_reported_fare := COALESCE(
    p_rider_reported_fare_paise,
    v_booking.agreed_fare_paise,
    v_booking.estimated_fare_paise
  );

  v_fare_mismatch := (
    v_booking.agreed_fare_paise IS NOT NULL
    AND v_reported_fare IS NOT NULL
    AND v_reported_fare <> v_booking.agreed_fare_paise
  );

  v_commission_base := COALESCE(
    v_booking.agreed_fare_paise,
    v_reported_fare,
    v_booking.estimated_fare_paise,
    0
  );
  v_commission_paise := round((v_commission_base::numeric * v_booking.commission_rate_bps_snapshot) / 10000.0)::integer;

  v_effective_commission_paise := CASE
    WHEN v_booking.payment_method = 'online' AND v_booking.ride_payment_status = 'captured' THEN
      v_booking.commission_amount_paise
    ELSE
      v_commission_paise
  END;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = 'completed',
    completed_at = COALESCE(completed_at, v_now),
    rider_reported_fare_paise = v_reported_fare,
    commission_amount_paise = v_effective_commission_paise,
    commission_settled = CASE
      WHEN v_booking.payment_method = 'cash' AND v_commission_paise = 0 THEN true
      ELSE v_booking.commission_settled
    END,
    fare_mismatch = CASE
      WHEN v_fare_mismatch THEN true
      ELSE v_booking.fare_mismatch
    END,
    fare_dispute_status = CASE
      WHEN v_fare_mismatch AND v_booking.fare_dispute_status = 'none' THEN 'flagged'::public.fare_dispute_status
      ELSE v_booking.fare_dispute_status
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'cash' THEN
    IF v_commission_paise > 0 THEN
      v_new_unpaid_rides := v_rider.unpaid_cash_rides_count + 1;
      v_new_due_paise := v_rider.commission_due_paise + v_commission_paise;
      v_now_blocked := v_rider.is_dues_blocked OR (
        v_new_unpaid_rides >= v_settings.max_unpaid_cash_rides
        AND v_new_due_paise > 0
      );

      PERFORM set_config('app.bypass_column_guard', 'on', true);

      UPDATE public.riders
      SET
        unpaid_cash_rides_count = v_new_unpaid_rides,
        commission_due_paise = v_new_due_paise,
        is_dues_blocked = v_now_blocked,
        is_online = CASE WHEN v_now_blocked THEN false ELSE v_rider.is_online END,
        requests_enabled = CASE WHEN v_now_blocked THEN false ELSE v_rider.requests_enabled END
      WHERE id = v_caller_rider_id;

      PERFORM set_config('app.bypass_column_guard', 'off', true);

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
        v_caller_rider_id,
        p_booking_id,
        'cash_ride_commission',
        v_commission_paise,
        0,
        1,
        v_new_due_paise,
        v_new_unpaid_rides,
        'Cash ride NGO commission accrued on completion',
        v_user_id
      );

      v_commission_posted := jsonb_build_object(
        'payment_method', 'cash',
        'commission_amount_paise', v_commission_paise,
        'unpaid_cash_rides_count', v_new_unpaid_rides,
        'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
        'commission_due_paise', v_new_due_paise,
        'is_dues_blocked', v_now_blocked
      );
    ELSE
      v_now_blocked := v_rider.is_dues_blocked;
      v_commission_posted := jsonb_build_object(
        'payment_method', 'cash',
        'commission_amount_paise', 0,
        'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
        'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
        'commission_due_paise', v_rider.commission_due_paise,
        'is_dues_blocked', v_rider.is_dues_blocked
      );
    END IF;
  ELSE
    v_now_blocked := v_rider.is_dues_blocked;
    v_commission_posted := jsonb_build_object(
      'payment_method', 'online',
      'commission_amount_paise', v_effective_commission_paise,
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
      'commission_due_paise', v_rider.commission_due_paise,
      'is_dues_blocked', v_rider.is_dues_blocked
    );
  END IF;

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
    p_booking_id,
    v_booking.request_id,
    v_booking.selected_response_id,
    'status_changed',
    'in_progress',
    'completed',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_caller_rider_id,
      'payment_method', v_booking.payment_method,
      'rider_reported_fare_paise', v_reported_fare,
      'commission_amount_paise', v_effective_commission_paise,
      'fare_mismatch', v_fare_mismatch,
      'rider_dues_blocked', v_now_blocked
    )
  );

  IF v_fare_mismatch THEN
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
      p_booking_id,
      v_booking.request_id,
      v_booking.selected_response_id,
      'fare_mismatch_flagged',
      'in_progress',
      'completed',
      NULL,
      'system',
      jsonb_build_object(
        'agreed_fare_paise', v_booking.agreed_fare_paise,
        'rider_reported_fare_paise', v_reported_fare
      )
    );
  END IF;

  IF v_is_v2 THEN
    -- Keep booking_schedule_blocks.released_at IS NULL on completed V2 rides so
    -- remaining turnaround and any late overrun block new slots in
    -- private.compute_driver_free_multirange(). Detect overlaps with later
    -- confirmed/active bookings and preserve both bookings while alerting staff.
    v_actual_effective_range := tstzrange(
      v_booking.scheduled_start_at,
      GREATEST(v_booking.expected_end_at, v_updated_booking.completed_at)
        + make_interval(mins => v_settings.turnaround_minutes),
      '[)'
    );

    FOR v_overlap IN
      SELECT
        b2.id AS booking_id,
        b2.booking_code,
        b2.request_id,
        b2.selected_response_id,
        b2.status,
        b2.schedule_revision,
        b2.scheduled_start_at,
        bsb.occupied_range
      FROM public.booking_schedule_blocks bsb
      JOIN public.bookings b2 ON b2.id = bsb.booking_id
      WHERE bsb.booking_id <> p_booking_id
        AND bsb.released_at IS NULL
        AND (
          bsb.rider_id = v_booking.assigned_rider_id
          OR (v_booking.ambulance_id IS NOT NULL AND bsb.ambulance_id = v_booking.ambulance_id)
        )
        AND b2.status IN ('confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress')
        AND bsb.occupied_range && v_actual_effective_range
      ORDER BY b2.scheduled_start_at ASC, b2.id ASC
    LOOP
      v_overlap_booking_ids := array_append(v_overlap_booking_ids, v_overlap.booking_id);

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
        v_overlap.booking_id,
        v_overlap.request_id,
        v_overlap.selected_response_id,
        'late_completion_overlap',
        v_overlap.status,
        v_overlap.status,
        NULL,
        'system',
        jsonb_build_object(
          'overrunning_booking_id', p_booking_id,
          'overrunning_booking_code', v_updated_booking.booking_code,
          'completed_at', v_updated_booking.completed_at,
          'turnaround_minutes', v_settings.turnaround_minutes,
          'effective_busy_until', upper(v_actual_effective_range)
        )
      );

      FOR v_admin IN
        SELECT p.id AS admin_user_id
        FROM public.profiles p
        WHERE p.role = 'admin'
          AND p.account_status = 'active'
      LOOP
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
          v_admin.admin_user_id,
          'v2_late_completion_overlap',
          'Schedule Overrun Overlap Alert',
          format(
            'Completed booking %s overran into scheduled booking %s.',
            v_updated_booking.booking_code,
            v_overlap.booking_code
          ),
          jsonb_build_object(
            'type', 'v2_late_completion_overlap',
            'overrunning_booking_id', p_booking_id,
            'affected_booking_id', v_overlap.booking_id,
            'affected_booking_code', v_overlap.booking_code,
            'effective_busy_until', upper(v_actual_effective_range)
          ),
          'pending',
          'not_applicable',
          v_overlap.request_id,
          NULL,
          v_overlap.booking_id,
          'fcm',
          v_overlap.schedule_revision,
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
    END LOOP;

    IF COALESCE(array_length(v_overlap_booking_ids, 1), 0) > 0 THEN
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
        p_booking_id,
        v_booking.request_id,
        v_booking.selected_response_id,
        'late_completion_overlap',
        'completed',
        'completed',
        NULL,
        'system',
        jsonb_build_object(
          'conflicting_booking_ids', to_jsonb(v_overlap_booking_ids),
          'completed_at', v_updated_booking.completed_at,
          'turnaround_minutes', v_settings.turnaround_minutes,
          'effective_busy_until', upper(v_actual_effective_range)
        )
      );
    END IF;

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
      v_booking.user_id,
      'v2_booking_completed',
      'Journey Completed',
      format('Your ambulance journey (%s) has been completed.', v_updated_booking.booking_code),
      jsonb_build_object(
        'type', 'v2_booking_completed',
        'booking_id', p_booking_id,
        'booking_code', v_updated_booking.booking_code,
        'status', 'completed',
        'payment_method', v_updated_booking.payment_method,
        'schedule_revision', v_updated_booking.schedule_revision
      ),
      'pending',
      'not_applicable',
      v_booking.request_id,
      NULL,
      p_booking_id,
      'fcm',
      v_updated_booking.schedule_revision,
      -1,
      v_now,
      'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_notif_id;

    IF v_notif_id IS NOT NULL THEN
      v_intent_ids := array_append(v_intent_ids, v_notif_id);
    END IF;

    RETURN jsonb_build_object(
      'booking', to_jsonb(v_updated_booking),
      'commission_posted', v_commission_posted,
      'notification_intent_ids', to_jsonb(v_intent_ids),
      'overrun_overlap_booking_ids', to_jsonb(v_overlap_booking_ids)
    );
  END IF;

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'commission_posted', v_commission_posted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Update `public.upsert_rider_location(...)` so V2 `driver_en_route`
--    counts as an active journey for adaptive ping intervals.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_rider_location(
  p_lat double precision,
  p_lng double precision,
  p_heading real DEFAULT NULL,
  p_speed_mps real DEFAULT NULL,
  p_accuracy_meters real DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider_id uuid;
  v_approval_status public.rider_approval_status;
  v_location public.rider_locations%ROWTYPE;
  v_has_active_ride boolean := false;
  v_within_service_area boolean := false;
  v_settings public.service_settings%ROWTYPE;
  v_recommended_interval integer;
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

  SELECT r.id, r.approval_status
  INTO v_rider_id, v_approval_status
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR v_approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required to publish live location.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_lat IS NULL
     OR p_lng IS NULL
     OR NOT (p_lat >= -90 AND p_lat <= 90)
     OR NOT (p_lng >= -180 AND p_lng <= 180)
     OR (p_heading IS NOT NULL AND NOT (p_heading >= 0 AND p_heading <= 360))
     OR (p_speed_mps IS NOT NULL AND NOT (p_speed_mps >= 0 AND p_speed_mps < 'Infinity'::real))
     OR (p_accuracy_meters IS NOT NULL AND NOT (p_accuracy_meters >= 0 AND p_accuracy_meters < 'Infinity'::real))
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Coordinates and telemetry values must be finite and within valid bounds.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.rider_locations (
    rider_id,
    location,
    latitude,
    longitude,
    heading,
    speed_mps,
    accuracy_meters,
    updated_at
  )
  VALUES (
    v_rider_id,
    extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography,
    p_lat,
    p_lng,
    p_heading,
    p_speed_mps,
    p_accuracy_meters,
    now()
  )
  ON CONFLICT (rider_id) DO UPDATE SET
    location = EXCLUDED.location,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    heading = EXCLUDED.heading,
    speed_mps = EXCLUDED.speed_mps,
    accuracy_meters = EXCLUDED.accuracy_meters,
    updated_at = now()
  RETURNING * INTO v_location;

  SELECT EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = v_rider_id
      AND (
        (b.dispatch_mode = 'user_selected' AND b.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress'))
        OR (b.dispatch_mode IN ('auto', 'manual_admin') AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress'))
      )
  )
  INTO v_has_active_ride;

  v_within_service_area := public.is_point_in_service_area(p_lat, p_lng);

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_recommended_interval := CASE
    WHEN v_has_active_ride THEN v_settings.active_ride_location_interval_seconds
    ELSE v_settings.idle_location_interval_seconds
  END;

  RETURN jsonb_build_object(
    'rider_id', v_location.rider_id,
    'latitude', v_location.latitude,
    'longitude', v_location.longitude,
    'heading', v_location.heading,
    'speed_mps', v_location.speed_mps,
    'accuracy_meters', v_location.accuracy_meters,
    'updated_at', v_location.updated_at,
    'has_active_ride', v_has_active_ride,
    'within_service_area', v_within_service_area,
    'recommended_interval_seconds', v_recommended_interval,
    'stale_after_seconds', v_settings.location_stale_seconds
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_rider_location(double precision, double precision, real, real, real) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_rider_location(double precision, double precision, real, real, real) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Update `public.auth_can_view_rider_location(target_rider_id)` and
--    `public.get_active_ride_tracking(p_booking_id)` + Add `public.get_live_location(p_booking_id)`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_can_view_rider_location(target_rider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.riders r
      JOIN public.profiles p ON p.id = r.user_id
      WHERE r.id = target_rider_id
        AND r.user_id = auth.uid()
        AND p.account_status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.profiles p ON p.id = b.user_id
      WHERE b.assigned_rider_id = target_rider_id
        AND b.user_id = auth.uid()
        AND p.account_status = 'active'
        AND (
          (b.dispatch_mode = 'user_selected' AND b.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress'))
          OR (b.dispatch_mode IN ('auto', 'manual_admin') AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress'))
        )
    );
$$;

REVOKE ALL ON FUNCTION public.auth_can_view_rider_location(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_can_view_rider_location(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_active_ride_tracking(
  p_booking_id uuid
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
  v_booking public.bookings%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_tracking_active boolean := false;
  v_assigned_rider jsonb := NULL;
  v_location public.rider_locations%ROWTYPE;
  v_rider_location jsonb := NULL;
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

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_is_service_role OR public.auth_is_admin() THEN
    NULL;
  ELSIF v_booking.user_id = v_caller_id THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_booking.assigned_rider_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.riders r
    WHERE r.id = v_booking.assigned_rider_id
      AND r.user_id = v_caller_id
  ) THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to view tracking for this booking.'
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

  v_tracking_active := (
    v_booking.assigned_rider_id IS NOT NULL
    AND (
      (v_booking.dispatch_mode = 'user_selected' AND v_booking.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress'))
      OR (v_booking.dispatch_mode IN ('auto', 'manual_admin') AND v_booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress'))
    )
  );

  IF v_booking.assigned_rider_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'rider_id', r.id,
      'full_name', p.full_name,
      'phone', p.phone,
      'avatar_url', p.avatar_url,
      'vehicle_number', r.vehicle_number,
      'vehicle_type', r.vehicle_type,
      'vehicle_model', r.vehicle_model
    )
    INTO v_assigned_rider
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.id = v_booking.assigned_rider_id;
  END IF;

  IF v_tracking_active THEN
    SELECT *
    INTO v_location
    FROM public.rider_locations rl
    WHERE rl.rider_id = v_booking.assigned_rider_id;

    IF FOUND THEN
      v_rider_location := jsonb_build_object(
        'latitude', v_location.latitude,
        'longitude', v_location.longitude,
        'heading', v_location.heading,
        'speed_mps', v_location.speed_mps,
        'accuracy_meters', v_location.accuracy_meters,
        'updated_at', v_location.updated_at,
        'is_stale', (v_location.updated_at < now() - make_interval(secs => v_settings.location_stale_seconds))
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'booking_code', v_booking.booking_code,
      'dispatch_mode', v_booking.dispatch_mode,
      'status', v_booking.status,
      'payment_method', v_booking.payment_method,
      'ride_payment_status', v_booking.ride_payment_status,
      'scheduled_start_at', v_booking.scheduled_start_at,
      'expected_end_at', v_booking.expected_end_at,
      'schedule_revision', v_booking.schedule_revision,
      'pickup_lat', v_booking.pickup_lat,
      'pickup_lng', v_booking.pickup_lng,
      'pickup_address', v_booking.pickup_address,
      'pickup_landmark', v_booking.pickup_landmark,
      'destination_lat', v_booking.destination_lat,
      'destination_lng', v_booking.destination_lng,
      'destination_address', v_booking.destination_address,
      'estimated_distance_meters', v_booking.estimated_distance_meters,
      'estimated_fare_paise', v_booking.estimated_fare_paise,
      'agreed_fare_paise', v_booking.agreed_fare_paise,
      'rider_reported_fare_paise', v_booking.rider_reported_fare_paise,
      'user_confirmed_fare_paise', v_booking.user_confirmed_fare_paise,
      'fare_mismatch', v_booking.fare_mismatch,
      'accepted_at', v_booking.accepted_at,
      'arrived_at', v_booking.arrived_at,
      'started_at', v_booking.started_at,
      'completed_at', v_booking.completed_at,
      'cancelled_at', v_booking.cancelled_at,
      'created_at', v_booking.created_at
    ),
    'tracking_active', v_tracking_active,
    'assigned_rider', v_assigned_rider,
    'rider_location', v_rider_location,
    'emergency_phone', v_settings.emergency_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_ride_tracking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_ride_tracking(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_live_location(
  p_booking_id uuid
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
  v_booking public.bookings%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_tracking_active boolean := false;
  v_location public.rider_locations%ROWTYPE;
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

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_is_service_role OR public.auth_is_admin() THEN
    NULL;
  ELSIF v_booking.user_id = v_caller_id THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_booking.assigned_rider_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.riders r
    WHERE r.id = v_booking.assigned_rider_id
      AND r.user_id = v_caller_id
  ) THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to view live location for this booking.'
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

  v_tracking_active := (
    v_booking.assigned_rider_id IS NOT NULL
    AND (
      (v_booking.dispatch_mode = 'user_selected' AND v_booking.status IN ('driver_en_route', 'arrived_at_pickup', 'in_progress'))
      OR (v_booking.dispatch_mode IN ('auto', 'manual_admin') AND v_booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress'))
    )
  );

  IF NOT v_tracking_active THEN
    RETURN jsonb_build_object(
      'booking_id', v_booking.id,
      'status', v_booking.status,
      'tracking_active', false,
      'latitude', NULL,
      'longitude', NULL,
      'heading', NULL,
      'speed_mps', NULL,
      'accuracy_meters', NULL,
      'updated_at', NULL,
      'is_stale', NULL,
      'stale_after_seconds', v_settings.location_stale_seconds
    );
  END IF;

  SELECT *
  INTO v_location
  FROM public.rider_locations rl
  WHERE rl.rider_id = v_booking.assigned_rider_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'booking_id', v_booking.id,
      'status', v_booking.status,
      'tracking_active', true,
      'latitude', NULL,
      'longitude', NULL,
      'heading', NULL,
      'speed_mps', NULL,
      'accuracy_meters', NULL,
      'updated_at', NULL,
      'is_stale', true,
      'stale_after_seconds', v_settings.location_stale_seconds
    );
  END IF;

  RETURN jsonb_build_object(
    'booking_id', v_booking.id,
    'status', v_booking.status,
    'tracking_active', true,
    'latitude', v_location.latitude,
    'longitude', v_location.longitude,
    'heading', v_location.heading,
    'speed_mps', v_location.speed_mps,
    'accuracy_meters', v_location.accuracy_meters,
    'updated_at', v_location.updated_at,
    'is_stale', (v_location.updated_at < now() - make_interval(secs => v_settings.location_stale_seconds)),
    'stale_after_seconds', v_settings.location_stale_seconds
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_live_location(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_live_location(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 18 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
