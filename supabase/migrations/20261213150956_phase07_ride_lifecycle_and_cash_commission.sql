-- ============================================================================
-- Phase 7, Migration 2: Strict Ride Lifecycle Transitions, Fare Mismatch
-- Flagging & Atomic Cash-Ride Commission Accrual / Auto-Block RPC
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.transition_ride_status(p_booking_id, p_next_status, p_rider_reported_fare_paise)
--    Strict deterministic lock order: bookings (FOR UPDATE) -> riders (FOR UPDATE)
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
  v_caller_rider_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_reported_fare integer;
  v_fare_mismatch boolean := false;
  v_commission_base integer := 0;
  v_commission_paise integer := 0;
  v_effective_commission_paise integer := 0;
  v_new_unpaid_rides integer := 0;
  v_new_due_paise bigint := 0;
  v_now_blocked boolean := false;
  v_commission_posted jsonb := NULL;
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

  v_caller_rider_id := public.auth_current_rider_id();
  IF v_caller_rider_id IS NULL THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_booking_id IS NULL
     OR p_next_status IS NULL
     OR p_next_status NOT IN ('arrived_at_pickup', 'in_progress', 'completed')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID and valid next ride status (arrived_at_pickup, in_progress, completed) are required.'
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

  IF NOT (
    (v_booking.status = 'accepted' AND p_next_status = 'arrived_at_pickup')
    OR (v_booking.status = 'arrived_at_pickup' AND p_next_status = 'in_progress')
    OR (v_booking.status = 'in_progress' AND p_next_status = 'completed')
  ) THEN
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
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      p_booking_id,
      'status_changed',
      v_booking.status,
      p_next_status,
      v_user_id,
      'rider',
      jsonb_build_object(
        'rider_id', v_caller_rider_id
      )
    );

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
      v_now_blocked := (
        v_new_unpaid_rides >= v_settings.max_unpaid_cash_rides
        AND v_new_due_paise > 0
      );

      PERFORM set_config('app.bypass_column_guard', 'on', true);

      UPDATE public.riders
      SET
        unpaid_cash_rides_count = v_new_unpaid_rides,
        commission_due_paise = v_new_due_paise,
        is_dues_blocked = v_now_blocked,
        is_online = CASE WHEN v_now_blocked THEN false ELSE v_rider.is_online END
      WHERE id = v_caller_rider_id;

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
    -- Online ride: commission is settled via Razorpay capture webhook; never accrue cash dues.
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
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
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

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'commission_posted', v_commission_posted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 7 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
