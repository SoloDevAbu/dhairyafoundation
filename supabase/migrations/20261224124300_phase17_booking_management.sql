-- ============================================================================
-- Phase 17, Migration 4 (Task 17.3): Booking Queries, Versioned Rescheduling,
-- Actor-Aware Cancellation & Notification Intent Validation
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.get_my_bookings(p_status, p_page, p_page_size)
--    Returns authorized booking summaries for the calling user (owner or
--    assigned driver). Exposes full route & counterparty contact ONLY to
--    authorized parties of that booking, masking counterparty phone after
--    terminal states.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_bookings(
  p_status text DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_clean_status text;
  v_status public.booking_status := NULL;
  v_tz text := 'Asia/Kolkata';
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

  v_clean_status := NULLIF(trim(COALESCE(p_status, '')), '');
  IF v_clean_status IS NOT NULL THEN
    BEGIN
      v_status := v_clean_status::public.booking_status;
    EXCEPTION
      WHEN invalid_text_representation THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Invalid booking status filter: %.', v_clean_status
          USING ERRCODE = 'P0001';
    END;
  END IF;

  SELECT COALESCE(s.calendar_timezone, 'Asia/Kolkata')
  INTO v_tz
  FROM public.service_settings s
  WHERE s.id = 1;

  v_caller_rider_id := public.auth_current_rider_id();

  WITH scoped AS (
    SELECT
      b.*,
      sc.code AS city_code,
      sc.label AS city_label,
      up.full_name AS owner_full_name,
      up.phone AS owner_phone,
      dp.full_name AS driver_full_name,
      dp.phone AS driver_phone,
      a.model AS ambulance_model,
      a.registration_number AS ambulance_registration_number,
      a.category AS ambulance_category,
      (
        b.status IN (
          'confirmed',
          'driver_en_route',
          'arrived_at_pickup',
          'in_progress',
          'accepted'
        )
      ) AS is_active_or_confirmed
    FROM public.bookings b
    LEFT JOIN public.service_cities sc ON sc.id = b.city_id
    JOIN public.profiles up ON up.id = b.user_id
    LEFT JOIN public.riders r ON r.id = b.assigned_rider_id
    LEFT JOIN public.profiles dp ON dp.id = r.user_id
    LEFT JOIN public.ambulances a ON a.id = b.ambulance_id
    WHERE (
      b.user_id = v_user_id
      OR (v_caller_rider_id IS NOT NULL AND b.assigned_rider_id = v_caller_rider_id)
    )
      AND (v_status IS NULL OR b.status = v_status)
  )
  SELECT count(*)::integer
  INTO v_total
  FROM scoped;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  WITH scoped AS (
    SELECT
      b.*,
      sc.code AS city_code,
      sc.label AS city_label,
      up.full_name AS owner_full_name,
      up.phone AS owner_phone,
      dp.full_name AS driver_full_name,
      dp.phone AS driver_phone,
      a.model AS ambulance_model,
      a.registration_number AS ambulance_registration_number,
      a.category AS ambulance_category,
      (
        b.status IN (
          'confirmed',
          'driver_en_route',
          'arrived_at_pickup',
          'in_progress',
          'accepted'
        )
      ) AS is_active_or_confirmed
    FROM public.bookings b
    LEFT JOIN public.service_cities sc ON sc.id = b.city_id
    JOIN public.profiles up ON up.id = b.user_id
    LEFT JOIN public.riders r ON r.id = b.assigned_rider_id
    LEFT JOIN public.profiles dp ON dp.id = r.user_id
    LEFT JOIN public.ambulances a ON a.id = b.ambulance_id
    WHERE (
      b.user_id = v_user_id
      OR (v_caller_rider_id IS NOT NULL AND b.assigned_rider_id = v_caller_rider_id)
    )
      AND (v_status IS NULL OR b.status = v_status)
  ),
  paged AS (
    SELECT *
    FROM scoped
    ORDER BY COALESCE(scheduled_start_at, created_at) DESC, created_at DESC, id DESC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'contract_version', CASE WHEN p.dispatch_mode = 'user_selected' THEN 'v2' ELSE 'legacy' END,
        'id', p.id,
        'booking_code', p.booking_code,
        'user_id', p.user_id,
        'assigned_rider_id', p.assigned_rider_id,
        'request_id', p.request_id,
        'selected_response_id', p.selected_response_id,
        'ambulance_id', p.ambulance_id,
        'city_id', p.city_id,
        'city_code', p.city_code,
        'city_label', p.city_label,
        'dispatch_mode', p.dispatch_mode,
        'status', p.status,
        'payment_method', p.payment_method,
        'ride_payment_status', p.ride_payment_status,
        'scheduled_start_at', CASE
          WHEN p.scheduled_start_at IS NOT NULL THEN private.format_ts_in_timezone(p.scheduled_start_at, v_tz)
          ELSE NULL
        END,
        'expected_end_at', CASE
          WHEN p.expected_end_at IS NOT NULL THEN private.format_ts_in_timezone(p.expected_end_at, v_tz)
          ELSE NULL
        END,
        'schedule_revision', p.schedule_revision,
        'estimated_distance_meters', p.estimated_distance_meters,
        'per_km_rate_paise_snapshot', p.per_km_rate_paise_snapshot,
        'estimated_fare_paise', p.estimated_fare_paise,
        'agreed_fare_paise', p.agreed_fare_paise,
        'commission_rate_bps_snapshot', p.commission_rate_bps_snapshot,
        'commission_amount_paise', p.commission_amount_paise,
        'commission_settled', p.commission_settled,
        'pickup_lat', p.pickup_lat,
        'pickup_lng', p.pickup_lng,
        'pickup_address', p.pickup_address,
        'destination_lat', p.destination_lat,
        'destination_lng', p.destination_lng,
        'destination_address', p.destination_address,
        'cancelled_at', p.cancelled_at,
        'cancelled_by_role', p.cancelled_by_role,
        'cancellation_reason', p.cancellation_reason,
        'owner_name', p.owner_full_name,
        'owner_phone', CASE
          WHEN p.is_active_or_confirmed OR p.user_id = v_user_id THEN p.owner_phone
          ELSE NULL
        END,
        'driver_name', p.driver_full_name,
        'driver_phone', CASE
          WHEN p.is_active_or_confirmed THEN p.driver_phone
          ELSE NULL
        END,
        'ambulance_model', p.ambulance_model,
        'ambulance_registration_number', p.ambulance_registration_number,
        'ambulance_category', p.ambulance_category,
        'created_at', p.created_at,
        'updated_at', p.updated_at
      )
      ORDER BY COALESCE(p.scheduled_start_at, p.created_at) DESC, p.created_at DESC, p.id DESC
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

REVOKE ALL ON FUNCTION public.get_my_bookings(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_bookings(text, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.reschedule_booking(p_booking_id, p_start_at, p_revision, p_idempotency_key)
--    Owner-only rescheduling for confirmed V2 bookings before scheduled start.
--    Ignores driver's `requests_enabled` toggle for existing commitments,
--    requires continued driver/vehicle approval, checks `p_revision`,
--    atomically updates `booking_schedule_blocks`, supersedes old reminders,
--    and leaves original slot intact on failure.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reschedule_booking(
  p_booking_id uuid,
  p_start_at timestamptz,
  p_revision integer,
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
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_req public.ambulance_requests%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_amb public.ambulances%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_request_hash text;
  v_idem_row record;
  v_slot record;
  v_occupied_range tstzrange;
  v_new_revision integer;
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

  IF p_booking_id IS NULL OR p_start_at IS NULL OR p_revision IS NULL OR p_revision < 1 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] booking_id, start_at, and positive integer revision are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock bookings first
  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking owner can reschedule this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.dispatch_mode <> 'user_selected' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Only V2 scheduled bookings can be rescheduled.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Replay idempotency key BEFORE checking STALE_REVISION so retries on a
  -- committed reschedule return the original result deterministically.
  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'booking_id', p_booking_id,
            'start_at', p_start_at,
            'revision', p_revision
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'reschedule_booking'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'reschedule_booking'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different reschedule payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_booking.status <> 'confirmed' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot be rescheduled.', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_now >= v_booking.scheduled_start_at THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking cannot be rescheduled at or after its scheduled start time.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.schedule_revision <> p_revision THEN
    RAISE EXCEPTION '[STALE_REVISION] Booking schedule was modified concurrently (expected revision %, got %).',
      v_booking.schedule_revision,
      p_revision
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock remaining resources in deterministic order:
  -- ambulance_requests -> driver_responses -> riders -> ambulances -> booking_schedule_blocks
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_booking.request_id
  FOR UPDATE;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = v_booking.selected_response_id
  FOR UPDATE;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_booking.assigned_rider_id
  FOR UPDATE;

  SELECT *
  INTO v_amb
  FROM public.ambulances a
  WHERE a.id = v_booking.ambulance_id
  FOR UPDATE;

  PERFORM 1
  FROM public.booking_schedule_blocks bsb
  WHERE bsb.released_at IS NULL
    AND (
      bsb.booking_id = p_booking_id
      OR bsb.rider_id = v_rider.id
      OR bsb.ambulance_id = v_amb.id
      OR bsb.user_id = v_user_id
    )
  ORDER BY bsb.id ASC
  FOR UPDATE;

  -- Require continued driver/vehicle/city approval while ignoring requests_enabled
  IF NOT FOUND
     OR v_amb.rider_id <> v_rider.id
     OR v_amb.is_primary <> true
     OR v_amb.review_status <> 'approved'
     OR NOT public.is_driver_v2_profile_eligible(v_rider.id, false)
     OR NOT EXISTS (
       SELECT 1
       FROM public.driver_service_locations dsl
       JOIN public.service_cities sc ON sc.id = dsl.city_id
       WHERE dsl.rider_id = v_rider.id
         AND dsl.city_id = v_booking.city_id
         AND dsl.approval_status = 'approved'
         AND dsl.is_active = true
         AND sc.is_active = true
     )
  THEN
    RAISE EXCEPTION '[DRIVER_INELIGIBLE] Assigned driver or vehicle is no longer approved for rescheduling.'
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

  -- Recompute slots excluding ONLY this booking's current schedule block.
  SELECT s.start_at, s.expected_end_at, s.occupied_until
  INTO v_slot
  FROM private.compute_driver_available_slots(
    v_rider.id,
    v_booking.estimated_distance_meters,
    NULL,
    NULL,
    p_booking_id,
    v_now
  ) AS s
  WHERE s.start_at = p_start_at
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[SLOT_UNAVAILABLE] Selected reschedule start time is not available.'
      USING ERRCODE = 'P0001';
  END IF;

  v_occupied_range := tstzrange(v_slot.start_at, v_slot.occupied_until, '[)');

  IF EXISTS (
    SELECT 1
    FROM public.booking_schedule_blocks bsb
    WHERE bsb.user_id = v_user_id
      AND bsb.booking_id <> p_booking_id
      AND bsb.released_at IS NULL
      AND bsb.occupied_range && v_occupied_range
  ) THEN
    RAISE EXCEPTION '[SLOT_UNAVAILABLE] Selected time overlaps another scheduled booking.'
      USING ERRCODE = 'P0001';
  END IF;

  v_new_revision := v_booking.schedule_revision + 1;

  -- Replace schedule block atomically; rollback on GiST exclusion violation.
  BEGIN
    UPDATE public.booking_schedule_blocks
    SET occupied_range = v_occupied_range
    WHERE booking_id = p_booking_id
      AND released_at IS NULL;

    IF NOT FOUND THEN
      INSERT INTO public.booking_schedule_blocks (
        booking_id,
        rider_id,
        ambulance_id,
        user_id,
        occupied_range
      )
      VALUES (
        p_booking_id,
        v_rider.id,
        v_amb.id,
        v_user_id,
        v_occupied_range
      );
    END IF;
  EXCEPTION
    WHEN exclusion_violation THEN
      RAISE EXCEPTION '[SLOT_UNAVAILABLE] Selected reschedule start time conflicts with another reservation.'
        USING ERRCODE = 'P0001';
  END;

  UPDATE public.bookings
  SET
    scheduled_start_at = v_slot.start_at,
    expected_end_at = v_slot.expected_end_at,
    schedule_revision = v_new_revision
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  -- Supersede prior revision pending/retry_scheduled intents for this booking.
  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'booking_rescheduled')
  WHERE booking_id = p_booking_id
    AND schedule_revision < v_new_revision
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
    'booking_rescheduled',
    'confirmed',
    'confirmed',
    v_user_id,
    'user',
    jsonb_build_object(
      'previous_start_at', v_booking.scheduled_start_at,
      'previous_end_at', v_booking.expected_end_at,
      'new_start_at', v_slot.start_at,
      'new_end_at', v_slot.expected_end_at,
      'previous_revision', v_booking.schedule_revision,
      'new_revision', v_new_revision
    )
  );

  v_start_ist := private.format_ts_in_timezone(v_slot.start_at, v_settings.calendar_timezone);

  -- Enqueue reschedule notices for both parties under new schedule_revision.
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
    'v2_booking_rescheduled',
    'Booking Rescheduled',
    format('Booking %s rescheduled to %s.', v_updated_booking.booking_code, v_start_ist),
    jsonb_build_object(
      'type', 'v2_booking_rescheduled',
      'booking_id', p_booking_id,
      'booking_code', v_updated_booking.booking_code,
      'scheduled_start_at', v_start_ist,
      'schedule_revision', v_new_revision
    ),
    'pending',
    'not_applicable',
    v_booking.request_id,
    NULL,
    p_booking_id,
    'fcm',
    v_new_revision,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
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
    v_rider.user_id,
    'v2_booking_rescheduled',
    'Scheduled Pickup Rescheduled',
    format('Booking %s moved to %s.', v_updated_booking.booking_code, v_start_ist),
    jsonb_build_object(
      'type', 'v2_booking_rescheduled',
      'booking_id', p_booking_id,
      'booking_code', v_updated_booking.booking_code,
      'scheduled_start_at', v_start_ist,
      'schedule_revision', v_new_revision
    ),
    'pending',
    'not_applicable',
    v_booking.request_id,
    v_resp.recipient_id,
    p_booking_id,
    'fcm',
    v_new_revision,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  -- Enqueue replacement future reminders under new schedule_revision.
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
        v_booking.user_id,
        'v2_booking_reminder',
        'Upcoming Ambulance Booking',
        format('Reminder: Booking %s is scheduled for %s.', v_updated_booking.booking_code, v_start_ist),
        jsonb_build_object(
          'type', 'v2_booking_reminder',
          'booking_id', p_booking_id,
          'booking_code', v_updated_booking.booking_code,
          'scheduled_start_at', v_start_ist,
          'schedule_revision', v_new_revision,
          'reminder_offset_minutes', v_offset
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        NULL,
        p_booking_id,
        'fcm',
        v_new_revision,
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
        format('Reminder: Scheduled pickup %s at %s.', v_updated_booking.booking_code, v_start_ist),
        jsonb_build_object(
          'type', 'v2_booking_reminder',
          'booking_id', p_booking_id,
          'booking_code', v_updated_booking.booking_code,
          'scheduled_start_at', v_start_ist,
          'schedule_revision', v_new_revision,
          'reminder_offset_minutes', v_offset
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        v_resp.recipient_id,
        p_booking_id,
        'fcm',
        v_new_revision,
        v_offset,
        v_reminder_due,
        'pending'
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;

  v_booking_json := jsonb_build_object(
    'contract_version', 'v2',
    'id', v_updated_booking.id,
    'booking_code', v_updated_booking.booking_code,
    'user_id', v_updated_booking.user_id,
    'assigned_rider_id', v_updated_booking.assigned_rider_id,
    'request_id', v_updated_booking.request_id,
    'selected_response_id', v_updated_booking.selected_response_id,
    'ambulance_id', v_updated_booking.ambulance_id,
    'city_id', v_updated_booking.city_id,
    'dispatch_mode', v_updated_booking.dispatch_mode,
    'status', v_updated_booking.status,
    'payment_method', v_updated_booking.payment_method,
    'ride_payment_status', v_updated_booking.ride_payment_status,
    'scheduled_start_at', private.format_ts_in_timezone(v_updated_booking.scheduled_start_at, v_settings.calendar_timezone),
    'expected_end_at', private.format_ts_in_timezone(v_updated_booking.expected_end_at, v_settings.calendar_timezone),
    'schedule_revision', v_updated_booking.schedule_revision,
    'estimated_distance_meters', v_updated_booking.estimated_distance_meters,
    'estimated_fare_paise', v_updated_booking.estimated_fare_paise,
    'agreed_fare_paise', v_updated_booking.agreed_fare_paise,
    'commission_rate_bps_snapshot', v_updated_booking.commission_rate_bps_snapshot,
    'commission_amount_paise', v_updated_booking.commission_amount_paise,
    'commission_settled', v_updated_booking.commission_settled,
    'created_at', v_updated_booking.created_at,
    'updated_at', v_updated_booking.updated_at
  );

  v_result := jsonb_build_object(
    'booking', v_booking_json,
    'previous_revision', v_booking.schedule_revision,
    'schedule_revision', v_updated_booking.schedule_revision,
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
      'reschedule_booking',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.reschedule_booking(uuid, timestamptz, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reschedule_booking(uuid, timestamptz, integer, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Extend `public.cancel_booking(p_booking_id, p_reason, p_idempotency_key)`
--    Drop the 2-arg overload so PostgREST resolves cleanly without ambiguity.
--    Preserves 100% of legacy `auto`/`manual_admin` behavior while adding V2
--    `user_selected` cancellation, block release, reminder suppression, and
--    durable counterparty notices.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.cancel_booking(uuid, text);

CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id uuid,
  p_reason text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_now timestamptz := now();
  v_actor_role text;
  v_audit_actor_role text;
  v_clean_reason text;
  v_request_hash text;
  v_idem_row record;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_target_status public.booking_status;
  v_captured_payment public.ride_payments%ROWTYPE;
  v_paid_rider public.riders%ROWTYPE;
  v_new_payable bigint;
  v_has_open_payments boolean := false;
  v_rider_user_id uuid;
  v_recipient_id uuid;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
  v_result jsonb;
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
  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 500 THEN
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

  -- Determine actor & role across both legacy and V2 models
  IF v_is_service_role OR public.auth_is_admin() THEN
    v_actor_role := 'admin';
    v_audit_actor_role := CASE
      WHEN v_is_service_role AND v_actor_id IS NULL THEN 'service_role'
      ELSE 'admin'
    END;
  ELSIF v_booking.user_id = v_actor_id THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
    v_actor_role := 'user';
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
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to cancel this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency replay when actor_id is present (authenticated user/rider/admin)
  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'booking_id', p_booking_id,
            'reason', v_clean_reason
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'cancel_booking'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'cancel_booking'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different cancellation payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_booking.dispatch_mode = 'user_selected' THEN
    v_target_status := 'cancelled';

    IF v_booking.status NOT IN ('confirmed', 'driver_en_route', 'arrived_at_pickup') THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] V2 booking in status % cannot be cancelled.', v_booking.status
        USING ERRCODE = 'P0001';
    END IF;

    IF v_clean_reason IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A cancellation reason is required.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    -- Legacy state rules
    IF v_actor_role = 'admin' THEN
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
    ELSIF v_actor_role = 'user' THEN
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
    ELSE
      v_target_status := 'cancelled_by_rider';
      IF v_booking.status NOT IN ('accepted', 'arrived_at_pickup') THEN
        RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking in status % cannot be cancelled by rider.', v_booking.status
          USING ERRCODE = 'P0001';
      END IF;
      IF v_clean_reason IS NULL THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] A cancellation reason is required for rider cancellations.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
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
    cancelled_by_role = v_actor_role,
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

  IF v_booking.dispatch_mode = 'user_selected' THEN
    -- Release scheduled reservation immediately so time becomes free again.
    UPDATE public.booking_schedule_blocks
    SET released_at = v_now
    WHERE booking_id = p_booking_id
      AND released_at IS NULL;

    -- Supersede any pending/retry_scheduled reminders or schedule notices.
    UPDATE public.notifications
    SET
      delivery_state = 'superseded',
      fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
      fcm_error = COALESCE(fcm_error, 'booking_cancelled')
    WHERE booking_id = p_booking_id
      AND delivery_state IN ('pending', 'retry_scheduled');
  ELSE
    UPDATE public.booking_offers
    SET
      status = 'superseded',
      responded_at = v_now
    WHERE booking_id = p_booking_id
      AND status = 'pending';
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
    'booking_cancelled',
    v_booking.status,
    v_target_status,
    v_actor_id,
    v_actor_role,
    jsonb_build_object(
      'reason', v_clean_reason,
      'cancelled_by_role', v_actor_role,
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
        'dispatch_mode', v_booking.dispatch_mode,
        'assigned_rider_id', v_booking.assigned_rider_id,
        'ride_payment_status', v_booking.ride_payment_status
      ),
      p_after_state := jsonb_build_object(
        'status', v_updated_booking.status,
        'cancelled_at', v_updated_booking.cancelled_at,
        'cancelled_by_role', v_updated_booking.cancelled_by_role,
        'ride_payment_status', v_updated_booking.ride_payment_status
      ),
      p_reason := v_clean_reason
    );
  END IF;

  IF v_booking.dispatch_mode = 'user_selected' THEN
    SELECT r.user_id, dr.recipient_id
    INTO v_rider_user_id, v_recipient_id
    FROM public.riders r
    LEFT JOIN public.driver_responses dr ON dr.id = v_booking.selected_response_id
    WHERE r.id = v_booking.assigned_rider_id;

    IF v_actor_role IN ('rider', 'admin') THEN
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
        'v2_booking_cancelled',
        'Ambulance Booking Cancelled',
        format('Booking %s was cancelled (%s).', v_updated_booking.booking_code, v_actor_role),
        jsonb_build_object(
          'type', 'v2_booking_cancelled',
          'booking_id', p_booking_id,
          'booking_code', v_updated_booking.booking_code,
          'cancelled_by_role', v_actor_role
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        NULL,
        p_booking_id,
        'fcm',
        v_booking.schedule_revision,
        -1,
        v_now,
        'pending'
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_notif_id;

      IF v_notif_id IS NOT NULL THEN
        v_intent_ids := array_append(v_intent_ids, v_notif_id);
      END IF;
    END IF;

    IF v_actor_role IN ('user', 'admin') AND v_rider_user_id IS NOT NULL THEN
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
        v_rider_user_id,
        'v2_booking_cancelled',
        'Scheduled Booking Cancelled',
        format('Booking %s was cancelled (%s).', v_updated_booking.booking_code, v_actor_role),
        jsonb_build_object(
          'type', 'v2_booking_cancelled',
          'booking_id', p_booking_id,
          'booking_code', v_updated_booking.booking_code,
          'cancelled_by_role', v_actor_role
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        v_recipient_id,
        p_booking_id,
        'fcm',
        v_booking.schedule_revision,
        -1,
        v_now,
        'pending'
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_notif_id;

      IF v_notif_id IS NOT NULL THEN
        v_intent_ids := array_append(v_intent_ids, v_notif_id);
      END IF;
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'cancelled_by_role', v_actor_role,
    'notification_intent_ids', to_jsonb(v_intent_ids)
  );

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id,
      scope,
      idempotency_key,
      request_hash,
      response_status,
      response_body
    )
    VALUES (
      v_actor_id,
      'cancel_booking',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_booking(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Update `public.claim_due_notification_intents(...)` for V2 Booking,
--    Sibling Closure, Reschedule, Reminder & Cancellation Intents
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
        END IF;
      ELSIF v_claimed.type = 'v2_booking_cancelled' THEN
        IF v_booking.status <> 'cancelled' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_cancelled:' || v_booking.status::text;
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

REVOKE ALL ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 17 Migration 4 RLS completeness verified across all % public tables.', v_table_count;
END $$;
