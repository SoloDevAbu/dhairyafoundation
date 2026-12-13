-- ============================================================================
-- Phase 8, Migration 1: Terminal Fare-Change Auto-Expiry Trigger &
-- Fare Accountability RPCs (request_fare_change, respond_fare_change,
-- submit_user_fare_confirmation)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Trigger: Expire pending fare change requests on terminal booking states
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_pending_fare_change_on_terminal_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  UPDATE public.fare_change_requests
  SET
    status = 'expired',
    responded_at = now()
  WHERE booking_id = NEW.id
    AND status = 'pending';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_expire_pending_fare_change ON public.bookings;
CREATE TRIGGER trg_bookings_expire_pending_fare_change
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  WHEN (
    NEW.status IN (
      'completed',
      'cancelled_by_user',
      'cancelled_by_rider',
      'cancelled_by_admin',
      'expired'
    )
    AND OLD.status IS DISTINCT FROM NEW.status
  )
  EXECUTE FUNCTION public.expire_pending_fare_change_on_terminal_booking();

-- ----------------------------------------------------------------------------
-- 2. RPC: public.request_fare_change(p_booking_id, p_proposed_fare_paise, p_reason)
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

  IF v_booking.status NOT IN ('accepted', 'arrived_at_pickup', 'in_progress') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Fare changes can only be requested during an active ride.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'online' AND v_booking.ride_payment_status = 'captured' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot change fare after online payment has already been captured.'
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
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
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
-- 3. RPC: public.respond_fare_change(p_request_id, p_decision)
--    Strict deterministic lock order: bookings (FOR UPDATE) -> fare_change_requests (FOR UPDATE)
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

  IF v_booking.status NOT IN ('accepted', 'arrived_at_pickup', 'in_progress')
     OR (v_booking.payment_method = 'online' AND v_booking.ride_payment_status = 'captured')
  THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Fare change request cannot be processed in the current booking or payment state.'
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
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_booking_id,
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
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_booking_id,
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
-- 4. RPC: public.submit_user_fare_confirmation(p_booking_id, p_confirmed_fare_paise)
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
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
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
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      p_booking_id,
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

  RAISE NOTICE 'Phase 8 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
