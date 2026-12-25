-- ============================================================================
-- Phase 18, Migration 2 (Tasks 18.2 & 18.3): V2 Fare Changes, Terminal
-- Auto-Expiry, Anomalous Capture Reconciliation, and V2 Event Links for
-- Fare Confirmation & Disputes
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update `trg_bookings_expire_pending_fare_change` to Include V2 Terminal
--    Statuses (`cancelled`, `no_show`) alongside `completed` and Legacy States
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_bookings_expire_pending_fare_change ON public.bookings;
CREATE TRIGGER trg_bookings_expire_pending_fare_change
  AFTER UPDATE OF status, ride_payment_status, assigned_rider_id ON public.bookings
  FOR EACH ROW
  WHEN (
    (
      NEW.status IN (
        'completed',
        'cancelled',
        'no_show',
        'cancelled_by_user',
        'cancelled_by_rider',
        'cancelled_by_admin',
        'expired'
      )
      AND OLD.status IS DISTINCT FROM NEW.status
    )
    OR (
      NEW.payment_method = 'online'
      AND NEW.ride_payment_status IN ('created', 'authorized', 'captured')
      AND OLD.ride_payment_status IS DISTINCT FROM NEW.ride_payment_status
    )
    OR (
      OLD.assigned_rider_id IS DISTINCT FROM NEW.assigned_rider_id
    )
  )
  EXECUTE FUNCTION public.expire_pending_fare_change_on_terminal_booking();

-- ----------------------------------------------------------------------------
-- 2. Extend `public.request_fare_change(...)` for V2 Pre-Completion Journeys
--    (`confirmed`, `driver_en_route`, `arrived_at_pickup`, `in_progress`)
--    while preserving legacy active-ride rules and post-capture locks.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_fare_change(
  p_booking_id uuid,
  p_proposed_fare_paise integer,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_caller_approval_status public.rider_approval_status;
  v_clean_reason text;
  v_booking public.bookings%ROWTYPE;
  v_request public.fare_change_requests%ROWTYPE;
  v_status_allowed boolean := false;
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

  v_clean_reason := trim(COALESCE(p_reason, ''));
  IF p_booking_id IS NULL
     OR p_proposed_fare_paise IS NULL
     OR p_proposed_fare_paise < 0
     OR length(v_clean_reason) < 3
     OR length(v_clean_reason) > 500
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid booking ID, non-negative proposed fare, and reason (3-500 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Authorize approved rider BEFORE acquiring FOR UPDATE row lock on bookings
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
      RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can request a fare change.'
        USING ERRCODE = 'P0001';
    END IF;

    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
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

  IF v_booking.assigned_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can request a fare change.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.dispatch_mode = 'user_selected' THEN
    v_status_allowed := v_booking.status IN (
      'confirmed',
      'driver_en_route',
      'arrived_at_pickup',
      'in_progress'
    );
  ELSE
    v_status_allowed := v_booking.status IN (
      'accepted',
      'arrived_at_pickup',
      'in_progress'
    );
  END IF;

  IF NOT v_status_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Fare changes can only be requested before ride completion or termination.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'online' AND (
    v_booking.ride_payment_status IN ('created', 'authorized', 'captured')
    OR EXISTS (
      SELECT 1
      FROM public.ride_payments rp
      WHERE rp.booking_id = p_booking_id
        AND rp.status IN ('created', 'authorized', 'captured')
    )
  ) THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot change fare once online payment has been initiated or captured.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'online' AND p_proposed_fare_paise = 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Proposed fare must be greater than zero for online payment bookings.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_proposed_fare_paise IS NOT DISTINCT FROM v_booking.agreed_fare_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Proposed fare must differ from the current agreed fare.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.fare_change_requests fcr
    WHERE fcr.booking_id = p_booking_id
      AND fcr.status = 'pending'
  ) THEN
    RAISE EXCEPTION '[CONFLICT] A pending fare change request already exists for this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    INSERT INTO public.fare_change_requests (
      booking_id,
      requested_by_rider_id,
      previous_fare_paise,
      proposed_fare_paise,
      reason,
      status
    )
    VALUES (
      p_booking_id,
      v_caller_rider_id,
      v_booking.agreed_fare_paise,
      p_proposed_fare_paise,
      v_clean_reason,
      'pending'
    )
    RETURNING * INTO v_request;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] A pending fare change request already exists for this booking.'
        USING ERRCODE = 'P0001';
  END;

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
    'fare_change_requested',
    v_booking.status,
    v_booking.status,
    v_user_id,
    'rider',
    jsonb_build_object(
      'request_id', v_request.id,
      'previous_fare_paise', v_booking.agreed_fare_paise,
      'proposed_fare_paise', p_proposed_fare_paise,
      'reason', v_clean_reason
    )
  );

  RETURN jsonb_build_object(
    'fare_change_request', to_jsonb(v_request),
    'booking_user_id', v_booking.user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_fare_change(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_fare_change(uuid, integer, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Extend `public.respond_fare_change(...)` for V2 Pre-Completion Journeys
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.respond_fare_change(
  p_request_id uuid,
  p_decision public.fare_change_status
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_booking_id uuid;
  v_booking_owner_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_request public.fare_change_requests%ROWTYPE;
  v_updated_request public.fare_change_requests%ROWTYPE;
  v_new_commission integer;
  v_rider_user_id uuid;
  v_status_allowed boolean := false;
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

  IF p_request_id IS NULL
     OR p_decision IS NULL
     OR p_decision NOT IN ('approved', 'rejected')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Request ID and decision (approved or rejected) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT fcr.booking_id
  INTO v_booking_id
  FROM public.fare_change_requests fcr
  WHERE fcr.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Fare change request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT b.user_id
  INTO v_booking_owner_id
  FROM public.bookings b
  WHERE b.id = v_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking_owner_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking user can respond to fare change requests.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict global lock acquisition order: bookings -> fare_change_requests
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
  INTO v_request
  FROM public.fare_change_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Fare change request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking user can respond to fare change requests.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_request.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Fare change request is no longer pending (%).', v_request.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.dispatch_mode = 'user_selected' THEN
    v_status_allowed := v_booking.status IN (
      'confirmed',
      'driver_en_route',
      'arrived_at_pickup',
      'in_progress'
    );
  ELSE
    v_status_allowed := v_booking.status IN (
      'accepted',
      'arrived_at_pickup',
      'in_progress'
    );
  END IF;

  IF NOT v_status_allowed
     OR v_booking.assigned_rider_id IS DISTINCT FROM v_request.requested_by_rider_id
     OR (
       v_booking.payment_method = 'online'
       AND (
         v_booking.ride_payment_status IN ('created', 'authorized', 'captured')
         OR EXISTS (
           SELECT 1
           FROM public.ride_payments rp
           WHERE rp.booking_id = v_booking_id
             AND rp.status IN ('created', 'authorized', 'captured')
         )
       )
     )
  THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Fare change request cannot be processed in the current booking, rider, or payment state.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'online'
     AND p_decision = 'approved'
     AND v_request.proposed_fare_paise <= 0
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Approved fare must be greater than zero for online payment bookings.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.fare_change_requests
  SET
    status = p_decision,
    responded_by_user_id = v_user_id,
    responded_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_updated_request;

  IF p_decision = 'approved' THEN
    v_new_commission := round(
      (v_request.proposed_fare_paise::numeric * v_booking.commission_rate_bps_snapshot) / 10000.0
    )::integer;

    UPDATE public.bookings
    SET
      agreed_fare_paise = v_request.proposed_fare_paise,
      commission_amount_paise = v_new_commission
    WHERE id = v_booking_id
    RETURNING * INTO v_updated_booking;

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
      v_booking_id,
      v_booking.request_id,
      v_booking.selected_response_id,
      'fare_change_approved',
      v_booking.status,
      v_booking.status,
      v_user_id,
      'user',
      jsonb_build_object(
        'request_id', p_request_id,
        'previous_fare_paise', v_request.previous_fare_paise,
        'agreed_fare_paise', v_request.proposed_fare_paise,
        'commission_amount_paise', v_new_commission
      )
    );
  ELSE
    v_updated_booking := v_booking;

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
      v_booking_id,
      v_booking.request_id,
      v_booking.selected_response_id,
      'fare_change_rejected',
      v_booking.status,
      v_booking.status,
      v_user_id,
      'user',
      jsonb_build_object(
        'request_id', p_request_id,
        'proposed_fare_paise', v_request.proposed_fare_paise
      )
    );
  END IF;

  SELECT r.user_id
  INTO v_rider_user_id
  FROM public.riders r
  WHERE r.id = v_request.requested_by_rider_id;

  RETURN jsonb_build_object(
    'fare_change_request', to_jsonb(v_updated_request),
    'booking', to_jsonb(v_updated_booking),
    'rider_user_id', v_rider_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.respond_fare_change(uuid, public.fare_change_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_fare_change(uuid, public.fare_change_status) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Update `public.settle_ride_payment_capture(...)` (service_role ONLY)
--    Settle completed/eligible bookings once while routing unexpected captures
--    (on cancelled/no_show/expired bookings or duplicate orders) to staff
--    reconciliation without corrupting state or erasing ledger history.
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
  v_now timestamptz := now();
  v_payment public.ride_payments%ROWTYPE;
  v_updated_payment public.ride_payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_rider_id uuid;
  v_rider public.riders%ROWTYPE;
  v_is_terminated_booking boolean := false;
  v_is_duplicate_capture boolean := false;
  v_anomaly_reason text;
  v_admin record;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');

  IF v_order_id IS NULL OR v_payment_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID, payment ID, and positive amount are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_payment
  FROM public.ride_payments
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ride payment order not found.'
      USING ERRCODE = 'P0001';
  END IF;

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

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_payment.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_is_terminated_booking := v_booking.status IN (
    'cancelled',
    'no_show',
    'cancelled_by_user',
    'cancelled_by_rider',
    'cancelled_by_admin',
    'expired',
    'no_rider_available'
  );

  v_is_duplicate_capture := (
    v_booking.ride_payment_status = 'captured'
    OR EXISTS (
      SELECT 1
      FROM public.ride_payments rp
      WHERE rp.booking_id = v_booking.id
        AND rp.status = 'captured'
        AND rp.id <> v_payment.id
    )
  );

  IF v_is_terminated_booking OR v_is_duplicate_capture THEN
    v_anomaly_reason := CASE
      WHEN v_is_duplicate_capture THEN 'duplicate_booking_capture'
      ELSE 'terminated_booking_capture:' || v_booking.status::text
    END;

    -- Preserve idx_ride_payments_one_captured_per_booking when another row already captured;
    -- otherwise record captured provider reference on ride_payments without crediting rider/ledger.
    UPDATE public.ride_payments
    SET
      status = CASE
        WHEN v_is_duplicate_capture THEN 'authorized'::public.payment_status
        ELSE 'captured'::public.payment_status
      END,
      razorpay_payment_id = v_payment_id,
      paid_at = COALESCE(paid_at, v_now),
      failure_reason = format(
        'Anomalous capture (%s) routed to staff reconciliation without ledger settlement.',
        v_anomaly_reason
      ),
      raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
    WHERE id = v_payment.id
    RETURNING * INTO v_updated_payment;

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
      v_booking.id,
      v_booking.request_id,
      v_booking.selected_response_id,
      'anomalous_payment_capture',
      v_booking.status,
      v_booking.status,
      NULL,
      'system',
      jsonb_build_object(
        'ride_payment_id', v_payment.id,
        'razorpay_order_id', v_order_id,
        'razorpay_payment_id', v_payment_id,
        'amount_paise', p_amount_paise,
        'reason', v_anomaly_reason
      )
    );

    PERFORM public.write_audit_log(
      p_actor_id := NULL,
      p_actor_role := 'service_role',
      p_action := 'payment.anomalous_capture_routed',
      p_entity_type := 'booking',
      p_entity_id := v_booking.id,
      p_before_state := jsonb_build_object(
        'booking_status', v_booking.status,
        'ride_payment_status', v_booking.ride_payment_status,
        'commission_settled', v_booking.commission_settled
      ),
      p_after_state := jsonb_build_object(
        'ride_payment_id', v_payment.id,
        'razorpay_order_id', v_order_id,
        'razorpay_payment_id', v_payment_id,
        'amount_paise', p_amount_paise,
        'reconciliation_required', true,
        'reason', v_anomaly_reason
      ),
      p_reason := 'Anomalous Razorpay capture routed to reconciliation'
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
        'v2_anomalous_payment_capture',
        'Payment Reconciliation Needed',
        format(
          'Unexpected payment capture (%s) received for booking %s in status %s.',
          v_payment_id,
          v_booking.booking_code,
          v_booking.status
        ),
        jsonb_build_object(
          'type', 'v2_anomalous_payment_capture',
          'booking_id', v_booking.id,
          'booking_code', v_booking.booking_code,
          'razorpay_order_id', v_order_id,
          'razorpay_payment_id', v_payment_id,
          'reason', v_anomaly_reason
        ),
        'pending',
        'not_applicable',
        v_booking.request_id,
        NULL,
        v_booking.id,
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
    END LOOP;

    RETURN jsonb_build_object(
      'already_processed', false,
      'anomalous_capture', true,
      'reconciliation_required', true,
      'reason', v_anomaly_reason,
      'ride_payment', to_jsonb(v_updated_payment),
      'booking_id', v_booking.id,
      'notification_intent_ids', to_jsonb(v_intent_ids)
    );
  END IF;

  v_rider_id := COALESCE(v_payment.rider_id, v_booking.assigned_rider_id);

  IF v_rider_id IS NOT NULL THEN
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = v_rider_id
    FOR UPDATE;
  END IF;

  UPDATE public.ride_payments
  SET
    status = 'captured',
    razorpay_payment_id = v_payment_id,
    rider_id = COALESCE(rider_id, v_rider_id),
    paid_at = v_now,
    failure_reason = NULL,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_payment.id
  RETURNING * INTO v_updated_payment;

  UPDATE public.bookings
  SET
    ride_payment_status = 'captured',
    commission_amount_paise = v_payment.commission_amount_paise,
    commission_settled = true
  WHERE id = v_booking.id;

  IF v_rider_id IS NOT NULL AND v_rider.id IS NOT NULL THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);

    UPDATE public.riders
    SET
      online_earnings_payable_paise = online_earnings_payable_paise + v_payment.rider_net_amount_paise
    WHERE id = v_rider.id
    RETURNING * INTO v_rider;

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
    'anomalous_capture', false,
    'ride_payment', to_jsonb(v_updated_payment),
    'booking_id', v_payment.booking_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Update `submit_user_fare_confirmation` & `admin_resolve_fare_dispute`
--    to include V2 `request_id` / `response_id` links on `booking_events`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_user_fare_confirmation(
  p_booking_id uuid,
  p_confirmed_fare_paise integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_booking_owner_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_new_mismatch boolean := false;
  v_final_mismatch boolean := false;
  v_next_dispute_status public.fare_dispute_status;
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
     OR p_confirmed_fare_paise IS NULL
     OR p_confirmed_fare_paise < 0
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID and non-negative confirmed fare are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT b.user_id
  INTO v_booking_owner_id
  FROM public.bookings b
  WHERE b.id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking_owner_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking user can confirm the final fare.'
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

  IF v_booking.user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking user can confirm the final fare.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'completed' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Final fare can only be confirmed for a completed ride.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.user_confirmed_fare_paise = p_confirmed_fare_paise THEN
    RETURN jsonb_build_object(
      'booking', to_jsonb(v_booking),
      'already_confirmed', true,
      'fare_mismatch', v_booking.fare_mismatch
    );
  END IF;

  IF v_booking.user_confirmed_fare_paise IS NOT NULL THEN
    RAISE EXCEPTION '[CONFLICT] Final fare has already been confirmed with a different amount.'
      USING ERRCODE = 'P0001';
  END IF;

  v_new_mismatch := (
    (v_booking.rider_reported_fare_paise IS NOT NULL AND p_confirmed_fare_paise <> v_booking.rider_reported_fare_paise)
    OR (v_booking.agreed_fare_paise IS NOT NULL AND p_confirmed_fare_paise <> v_booking.agreed_fare_paise)
  );
  v_final_mismatch := v_booking.fare_mismatch OR v_new_mismatch;
  v_next_dispute_status := CASE
    WHEN v_final_mismatch AND v_booking.fare_dispute_status = 'none' THEN 'flagged'::public.fare_dispute_status
    ELSE v_booking.fare_dispute_status
  END;

  UPDATE public.bookings
  SET
    user_confirmed_fare_paise = p_confirmed_fare_paise,
    fare_mismatch = v_final_mismatch,
    fare_dispute_status = v_next_dispute_status
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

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
    'user_fare_confirmed',
    v_booking.status,
    v_booking.status,
    v_user_id,
    'user',
    jsonb_build_object(
      'user_confirmed_fare_paise', p_confirmed_fare_paise,
      'rider_reported_fare_paise', v_booking.rider_reported_fare_paise,
      'agreed_fare_paise', v_booking.agreed_fare_paise,
      'fare_mismatch', v_final_mismatch
    )
  );

  IF v_new_mismatch AND NOT v_booking.fare_mismatch THEN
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
      v_booking.status,
      v_booking.status,
      NULL,
      'system',
      jsonb_build_object(
        'agreed_fare_paise', v_booking.agreed_fare_paise,
        'rider_reported_fare_paise', v_booking.rider_reported_fare_paise,
        'user_confirmed_fare_paise', p_confirmed_fare_paise
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'already_confirmed', false,
    'fare_mismatch', v_final_mismatch
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_user_fare_confirmation(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_user_fare_confirmation(uuid, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_resolve_fare_dispute(
  p_booking_id uuid,
  p_status public.fare_dispute_status,
  p_notes text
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
  v_clean_notes text;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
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

  v_clean_notes := trim(COALESCE(p_notes, ''));

  IF p_booking_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('under_review', 'resolved')
     OR length(v_clean_notes) < 3
     OR length(v_clean_notes) > 1000
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID, dispute status (under_review or resolved), and notes (3-1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_booking.fare_mismatch AND v_booking.fare_dispute_status = 'none' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking has no flagged fare discrepancy.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.fare_dispute_status = p_status
     AND COALESCE(v_booking.fare_dispute_notes, '') = v_clean_notes
  THEN
    RETURN jsonb_build_object(
      'booking', to_jsonb(v_booking),
      'updated', false
    );
  END IF;

  IF v_booking.fare_dispute_status = 'resolved' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Resolved fare disputes cannot be modified or reopened.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings
  SET
    fare_dispute_status = p_status,
    fare_dispute_notes = v_clean_notes,
    fare_dispute_resolved_by = CASE
      WHEN p_status = 'resolved' THEN v_actor_id
      ELSE fare_dispute_resolved_by
    END,
    fare_dispute_resolved_at = CASE
      WHEN p_status = 'resolved' THEN now()
      ELSE fare_dispute_resolved_at
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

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
    'fare_dispute_updated',
    v_booking.status,
    v_booking.status,
    v_actor_id,
    'admin',
    jsonb_build_object(
      'from_dispute_status', v_booking.fare_dispute_status,
      'to_dispute_status', p_status,
      'notes', v_clean_notes
    )
  );

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'booking.fare_dispute_updated',
    p_entity_type := 'booking',
    p_entity_id := p_booking_id,
    p_before_state := jsonb_build_object(
      'fare_dispute_status', v_booking.fare_dispute_status,
      'fare_dispute_notes', v_booking.fare_dispute_notes,
      'fare_dispute_resolved_by', v_booking.fare_dispute_resolved_by,
      'fare_dispute_resolved_at', v_booking.fare_dispute_resolved_at
    ),
    p_after_state := jsonb_build_object(
      'fare_dispute_status', v_updated_booking.fare_dispute_status,
      'fare_dispute_notes', v_updated_booking.fare_dispute_notes,
      'fare_dispute_resolved_by', v_updated_booking.fare_dispute_resolved_by,
      'fare_dispute_resolved_at', v_updated_booking.fare_dispute_resolved_at
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_fare_dispute(uuid, public.fare_dispute_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_fare_dispute(uuid, public.fare_dispute_status, text) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 18 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
