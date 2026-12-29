ALTER TABLE public.profiles
  ADD COLUMN city text CHECK (city = btrim(city) AND char_length(city) BETWEEN 2 AND 120),
  ADD COLUMN emergency_contact_phone text CHECK (emergency_contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  ADD COLUMN ride_updates_enabled boolean NOT NULL DEFAULT true;

-- Replace these three fields together. Existing own-active RLS also supports partial PATCH.
CREATE FUNCTION public.update_my_profile(p_city text, p_emergency_contact_phone text, p_ride_updates_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  UPDATE public.profiles SET city = btrim(p_city),
    emergency_contact_phone = btrim(p_emergency_contact_phone),
    ride_updates_enabled = p_ride_updates_enabled
  WHERE id = auth.uid() AND account_status = 'active'
  RETURNING jsonb_build_object('city', city, 'emergency_contact_phone', emergency_contact_phone,
    'ride_updates_enabled', ride_updates_enabled) INTO result;
  IF NOT FOUND THEN RAISE EXCEPTION '[FORBIDDEN] Active account required.'; END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.update_my_profile(text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text,text,boolean) TO authenticated;

CREATE FUNCTION public.unblock_driver_availability(p_exception_id uuid, p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE driver public.riders%ROWTYPE;
BEGIN
  IF NOT public.auth_is_active_user() THEN RAISE EXCEPTION '[FORBIDDEN] Active account required.'; END IF;
  SELECT * INTO driver FROM public.riders WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR driver.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Driver unavailable.';
  END IF;
  IF driver.schedule_revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION '[STALE_REVISION] Refresh the driver calendar.';
  END IF;
  DELETE FROM public.driver_availability_exceptions
    WHERE id = p_exception_id AND rider_id = driver.id;
  IF NOT FOUND THEN RAISE EXCEPTION '[NOT_FOUND] Exception unavailable.'; END IF;
  PERFORM set_config('app.bypass_column_guard', 'on', true);
  UPDATE public.riders SET schedule_revision = schedule_revision + 1 WHERE id = driver.id;
  PERFORM set_config('app.bypass_column_guard', 'off', true);
  RETURN jsonb_build_object('rider_id', driver.id, 'schedule_revision', driver.schedule_revision + 1,
    'exception_id', p_exception_id);
END;
$$;
REVOKE ALL ON FUNCTION public.unblock_driver_availability(uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unblock_driver_availability(uuid,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_session_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_has_rider boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] User profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  LIMIT 1;

  v_has_rider := FOUND;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'phone', v_profile.phone,
      'avatar_url', v_profile.avatar_url,
      'role', v_profile.role,
      'account_status', v_profile.account_status,
      'status_reason', v_profile.status_reason,
      'blood_alert_opt_in', v_profile.blood_alert_opt_in,
      'city', v_profile.city,
      'emergency_contact_phone', v_profile.emergency_contact_phone,
      'ride_updates_enabled', v_profile.ride_updates_enabled,
      'created_at', v_profile.created_at,
      'updated_at', v_profile.updated_at
    ),
    'account_status', v_profile.account_status,
    'role', v_profile.role,
    'rider', CASE
      WHEN v_has_rider THEN jsonb_build_object(
        'id', v_rider.id,
        'approval_status', v_rider.approval_status,
        'is_online', v_rider.is_online,
        'requests_enabled', v_rider.requests_enabled,
        'rate_paise_per_km', v_rider.rate_paise_per_km,
        'approved_portrait_id', v_rider.approved_portrait_id,
        'schedule_revision', v_rider.schedule_revision,
        'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
        'commission_due_paise', v_rider.commission_due_paise,
        'online_earnings_payable_paise', v_rider.online_earnings_payable_paise,
        'is_dues_blocked', v_rider.is_dues_blocked,
        'last_commission_settled_at', v_rider.last_commission_settled_at,
        'vehicle_number', v_rider.vehicle_number,
        'vehicle_type', v_rider.vehicle_type
      )
      ELSE NULL
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_session_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_session_context() TO authenticated, service_role;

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
      ELSIF v_claimed.type = 'v2_booking_no_show' THEN
        IF v_booking.status <> 'no_show' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_no_show:' || v_booking.status::text;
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
      ELSIF v_claimed.type = 'v2_suspension_booking_alert' THEN
        IF v_booking.status NOT IN (
          'confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress',
          'requested', 'offering', 'accepted'
        ) THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_no_longer_active:' || v_booking.status::text;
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
        AND dt.is_active = true AND v_profile.ride_updates_enabled;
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
