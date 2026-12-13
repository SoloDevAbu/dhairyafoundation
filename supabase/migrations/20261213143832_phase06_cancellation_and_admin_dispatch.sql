-- ============================================================================
-- Phase 6, Migration 3: Role-Enforced Booking Cancellation & Audited Admin
-- Manual Dispatch / Rider Reassignment RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.cancel_booking(p_booking_id, p_reason)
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

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');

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

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = v_target_status,
    cancelled_by = v_actor_id,
    cancellation_reason = v_clean_reason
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
        'assigned_rider_id', v_booking.assigned_rider_id
      ),
      p_after_state := jsonb_build_object(
        'status', v_updated_booking.status,
        'cancelled_at', v_updated_booking.cancelled_at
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
-- 2. RPC: public.admin_assign_or_reassign_rider(p_booking_id, p_rider_id, p_reason)
--    Lock order: bookings (FOR UPDATE) -> riders (FOR UPDATE)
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
  v_rider_profile public.profiles%ROWTYPE;
  v_prev_rider_id uuid;
  v_is_reassignment boolean;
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
  IF p_booking_id IS NULL OR p_rider_id IS NULL OR v_clean_reason IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID, rider ID, and non-empty reason are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict lock ordering: bookings -> riders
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
  WHERE id = p_rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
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

  UPDATE public.booking_offers
  SET
    status = 'superseded',
    responded_at = now()
  WHERE booking_id = p_booking_id
    AND status = 'pending';

  v_prev_rider_id := v_booking.assigned_rider_id;
  v_is_reassignment := (v_prev_rider_id IS NOT NULL);

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    assigned_rider_id = p_rider_id,
    status = 'accepted',
    dispatch_mode = 'manual_admin',
    accepted_at = now(),
    arrived_at = NULL
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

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
-- 3. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 6 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
