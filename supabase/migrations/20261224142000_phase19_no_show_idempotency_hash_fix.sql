-- ============================================================================
-- Phase 19, Migration 3: Fix `admin_record_no_show` Idempotency Hash
-- Compute idempotency digest from caller-provided normalized inputs before
-- defaulting omitted `attempted_at` timestamps with `now()`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_record_no_show(
  p_booking_id uuid,
  p_evidence jsonb,
  p_idempotency_key uuid DEFAULT NULL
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
  v_now timestamptz := now();

  v_notes text;
  v_attempts jsonb;
  v_attempt jsonb;
  v_channel text;
  v_outcome text;
  v_attempted_at text;
  v_hash_attempts jsonb := '[]'::jsonb;
  v_sanitized_attempts jsonb := '[]'::jsonb;
  v_sanitized_evidence jsonb;

  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider_user_id uuid;
  v_recipient_id uuid;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];

  v_request_hash text;
  v_idem_row record;
  v_audit_id uuid;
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

  IF p_booking_id IS NULL OR p_evidence IS NULL OR jsonb_typeof(p_evidence) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] booking_id and evidence JSON object are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_notes := NULLIF(trim(COALESCE(p_evidence ->> 'notes', '')), '');
  IF v_notes IS NULL OR char_length(v_notes) < 5 OR char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Evidence notes (5 to 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_attempts := p_evidence -> 'contact_attempts';
  IF v_attempts IS NULL
     OR jsonb_typeof(v_attempts) <> 'array'
     OR jsonb_array_length(v_attempts) < 1
     OR jsonb_array_length(v_attempts) > 20
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Evidence must include between 1 and 20 documented contact_attempts.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_attempt IN SELECT * FROM jsonb_array_elements(v_attempts) LOOP
    IF jsonb_typeof(v_attempt) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Each contact_attempt must be a JSON object.'
        USING ERRCODE = 'P0001';
    END IF;
    v_channel := lower(trim(COALESCE(v_attempt ->> 'channel', '')));
    v_outcome := NULLIF(trim(COALESCE(v_attempt ->> 'outcome', '')), '');
    v_attempted_at := NULLIF(trim(COALESCE(v_attempt ->> 'attempted_at', '')), '');

    IF v_channel NOT IN ('phone', 'sms', 'in_app', 'other') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.channel must be phone, sms, in_app, or other.'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_outcome IS NULL OR char_length(v_outcome) < 2 OR char_length(v_outcome) > 200 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.outcome must be between 2 and 200 characters.'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_attempted_at IS NOT NULL THEN
      BEGIN
        PERFORM v_attempted_at::timestamptz;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.attempted_at must be a valid ISO timestamp.'
          USING ERRCODE = 'P0001';
      END;
    END IF;

    v_hash_attempts := v_hash_attempts || jsonb_build_object(
      'channel', v_channel,
      'outcome', v_outcome,
      'attempted_at', v_attempted_at
    );

    v_sanitized_attempts := v_sanitized_attempts || jsonb_build_object(
      'channel', v_channel,
      'outcome', v_outcome,
      'attempted_at', COALESCE(v_attempted_at, to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    );
  END LOOP;

  v_sanitized_evidence := jsonb_build_object(
    'contact_attempts', v_sanitized_attempts,
    'notes', v_notes
  );

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'booking_id', p_booking_id,
            'evidence', jsonb_build_object(
              'contact_attempts', v_hash_attempts,
              'notes', v_notes
            )
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_record_no_show'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_record_no_show'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different no-show payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_booking.dispatch_mode <> 'user_selected' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] No-show recording is only supported for V2 user_selected bookings.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'arrived_at_pickup' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking must be at arrived_at_pickup to record no-show (current: %).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.scheduled_start_at IS NULL OR v_now < v_booking.scheduled_start_at THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot record no-show before the scheduled pickup time.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = 'no_show',
    no_show_at = v_now,
    no_show_recorded_by = v_actor_id,
    no_show_evidence = v_sanitized_evidence
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  UPDATE public.booking_schedule_blocks
  SET released_at = v_now
  WHERE booking_id = p_booking_id
    AND released_at IS NULL;

  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'booking_no_show')
  WHERE booking_id = p_booking_id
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
    'booking_no_show',
    'arrived_at_pickup',
    'no_show',
    v_actor_id,
    v_actor_role,
    jsonb_build_object(
      'no_show_at', v_now,
      'contact_attempts_count', jsonb_array_length(v_sanitized_attempts),
      'evidence', v_sanitized_evidence
    )
  );

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'booking.no_show_recorded',
    p_entity_type := 'booking',
    p_entity_id := p_booking_id,
    p_before_state := jsonb_build_object(
      'status', v_booking.status,
      'scheduled_start_at', v_booking.scheduled_start_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_booking.status,
      'no_show_at', v_updated_booking.no_show_at,
      'contact_attempts_count', jsonb_array_length(v_sanitized_attempts)
    ),
    p_reason := v_notes
  );

  SELECT r.user_id, dr.recipient_id
  INTO v_rider_user_id, v_recipient_id
  FROM public.riders r
  LEFT JOIN public.driver_responses dr ON dr.id = v_booking.selected_response_id
  WHERE r.id = v_booking.assigned_rider_id;

  INSERT INTO public.notifications (
    user_id, type, title, body, data, fcm_status, sms_status,
    request_id, recipient_id, booking_id, channel, schedule_revision,
    reminder_offset_minutes, due_at, delivery_state
  )
  VALUES (
    v_booking.user_id,
    'v2_booking_no_show',
    'Booking Marked No-Show',
    format('Booking %s was marked as no-show after documented contact attempts.', v_updated_booking.booking_code),
    jsonb_build_object(
      'type', 'v2_booking_no_show',
      'booking_id', p_booking_id,
      'booking_code', v_updated_booking.booking_code
    ),
    'pending', 'not_applicable',
    v_booking.request_id, NULL, p_booking_id, 'fcm',
    v_booking.schedule_revision, -1, v_now, 'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  IF v_rider_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, type, title, body, data, fcm_status, sms_status,
      request_id, recipient_id, booking_id, channel, schedule_revision,
      reminder_offset_minutes, due_at, delivery_state
    )
    VALUES (
      v_rider_user_id,
      'v2_booking_no_show',
      'Pickup Marked No-Show',
      format('Booking %s was closed as no-show; your schedule slot has been released.', v_updated_booking.booking_code),
      jsonb_build_object(
        'type', 'v2_booking_no_show',
        'booking_id', p_booking_id,
        'booking_code', v_updated_booking.booking_code
      ),
      'pending', 'not_applicable',
      v_booking.request_id, v_recipient_id, p_booking_id, 'fcm',
      v_booking.schedule_revision, -1, v_now, 'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_notif_id;

    IF v_notif_id IS NOT NULL THEN
      v_intent_ids := array_append(v_intent_ids, v_notif_id);
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'audit_log_id', v_audit_id,
    'notification_intent_ids', to_jsonb(v_intent_ids)
  );

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id, scope, idempotency_key, request_hash, response_status, response_body
    )
    VALUES (
      v_actor_id, 'admin_record_no_show', p_idempotency_key::text, v_request_hash, 200, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_no_show(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_no_show(uuid, jsonb, uuid) TO authenticated, service_role;

-- End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 19 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
