-- ============================================================================
-- Phase 8, Migration 3 (Forward-Only): Security & Accounting Hardening
-- Fixes:
--   1. Drop direct PostgREST INSERT RLS policies on complaints & ride_feedback
--      so all inserts flow strictly through submit_complaint / submit_ride_feedback.
--   2. Prevent online ride_payments desync & 0-paise online fare changes, and
--      auto-expire pending fare_change_requests on terminal status, online
--      payment initiation/capture, and admin rider reassignment.
--   3. Harden respond_fare_change against stale rider requests & open orders.
--   4. Harden admin_resolve_fare_dispute closed-state immutability and
--      admin_update_complaint in_review idempotency.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enforce RPC-Only Inserts for public.complaints & public.ride_feedback
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS complaints_insert_own_active ON public.complaints;
DROP POLICY IF EXISTS ride_feedback_insert_own_completed ON public.ride_feedback;

-- ----------------------------------------------------------------------------
-- 2. Expand Auto-Expiry Trigger for Pending Fare Change Requests
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_bookings_expire_pending_fare_change ON public.bookings;
CREATE TRIGGER trg_bookings_expire_pending_fare_change
  AFTER UPDATE OF status, ride_payment_status, assigned_rider_id ON public.bookings
  FOR EACH ROW
  WHEN (
    (
      NEW.status IN (
        'completed',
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
-- 3. Harden public.request_fare_change(...)
--    - Reject once online payment is initiated or captured (ride_payment_status
--      or open ride_payments rows)
--    - Reject 0-paise proposed fare on online payment bookings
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
-- 4. Harden public.respond_fare_change(...)
--    - Verify requester is still the assigned rider
--    - Block once online payment is initiated or captured
--    - Block 0-paise proposed fare on online payment bookings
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
-- 5. Harden public.admin_resolve_fare_dispute(...)
--    Reject any modification to already-'resolved' disputes (after exact idempotent replay)
-- ----------------------------------------------------------------------------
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
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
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
-- 6. Harden public.admin_update_complaint(...)
--    Avoid no-op audit_logs on in_review when p_resolution_notes IS NULL
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_complaint(
  p_complaint_id uuid,
  p_status public.complaint_status,
  p_resolution_notes text DEFAULT NULL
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
  v_complaint public.complaints%ROWTYPE;
  v_updated_complaint public.complaints%ROWTYPE;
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

  v_clean_notes := NULLIF(trim(COALESCE(p_resolution_notes, '')), '');

  IF p_complaint_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('in_review', 'resolved', 'dismissed')
     OR (v_clean_notes IS NOT NULL AND length(v_clean_notes) > 1000)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Complaint ID, valid status (in_review, resolved, dismissed), and resolution notes (<= 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_status IN ('resolved', 'dismissed')
     AND length(COALESCE(v_clean_notes, '')) < 3
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Resolution notes are required when resolving or dismissing a complaint.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_complaint
  FROM public.complaints c
  WHERE c.id = p_complaint_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Complaint not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_complaint.status = p_status
     AND COALESCE(v_complaint.resolution_notes, '') = COALESCE(v_clean_notes, v_complaint.resolution_notes, '')
  THEN
    RETURN jsonb_build_object(
      'complaint', to_jsonb(v_complaint),
      'updated', false
    );
  END IF;

  IF v_complaint.status IN ('resolved', 'dismissed') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Closed complaints cannot transition to another status.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.complaints
  SET
    status = p_status,
    resolution_notes = COALESCE(v_clean_notes, resolution_notes),
    resolved_by = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN v_actor_id
      ELSE resolved_by
    END,
    resolved_at = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN now()
      ELSE resolved_at
    END
  WHERE id = p_complaint_id
  RETURNING * INTO v_updated_complaint;

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'complaint.status_updated',
    p_entity_type := 'complaint',
    p_entity_id := p_complaint_id,
    p_before_state := jsonb_build_object(
      'status', v_complaint.status,
      'resolution_notes', v_complaint.resolution_notes,
      'resolved_by', v_complaint.resolved_by,
      'resolved_at', v_complaint.resolved_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_complaint.status,
      'resolution_notes', v_updated_complaint.resolution_notes,
      'resolved_by', v_updated_complaint.resolved_by,
      'resolved_at', v_updated_complaint.resolved_at
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'complaint', to_jsonb(v_updated_complaint),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 8 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
