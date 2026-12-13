-- ============================================================================
-- Phase 5, Migration 1: Anonymous Idempotency Index & Atomic Payment Settlement RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Partial Unique Index for Anonymous Idempotency Keys
--    Standard UNIQUE (actor_id, scope, idempotency_key) treats NULL actor_id as
--    distinct in PostgreSQL; this index enforces uniqueness when actor_id IS NULL.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_idempotency_keys_anon_unique
  ON public.idempotency_keys (scope, idempotency_key)
  WHERE actor_id IS NULL;

-- Ensure internal reliability tables remain strictly RLS-locked (service_role only).
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.settle_ride_payment_capture (service_role ONLY)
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
  v_payment public.ride_payments%ROWTYPE;
  v_updated_payment public.ride_payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_rider_id uuid;
  v_rider public.riders%ROWTYPE;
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
    paid_at = now(),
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
    'ride_payment', to_jsonb(v_updated_payment),
    'booking_id', v_payment.booking_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_ride_payment_capture(text, text, integer, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.settle_ride_payment_failure (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_ride_payment_failure(
  p_razorpay_order_id text,
  p_razorpay_payment_id text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_order_id text;
  v_clean_payment_id text;
  v_clean_reason text;
  v_payment public.ride_payments%ROWTYPE;
  v_updated_payment public.ride_payments%ROWTYPE;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  IF v_order_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID is required.'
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
      'ignored_after_capture', true,
      'ride_payment', to_jsonb(v_payment)
    );
  END IF;

  v_clean_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');
  v_clean_reason := COALESCE(NULLIF(trim(COALESCE(p_failure_reason, '')), ''), 'Payment failed');

  UPDATE public.ride_payments
  SET
    status = 'failed',
    razorpay_payment_id = COALESCE(v_clean_payment_id, razorpay_payment_id),
    failure_reason = v_clean_reason,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_payment.id
  RETURNING * INTO v_updated_payment;

  UPDATE public.bookings
  SET ride_payment_status = 'failed'
  WHERE id = v_payment.booking_id
    AND ride_payment_status IS DISTINCT FROM 'captured';

  RETURN jsonb_build_object(
    'already_processed', false,
    'ride_payment', to_jsonb(v_updated_payment)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_ride_payment_failure(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_ride_payment_failure(text, text, text, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.settle_commission_payment_capture (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_commission_payment_capture(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise bigint,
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
  v_settlement public.rider_commission_settlements%ROWTYPE;
  v_updated_settlement public.rider_commission_settlements%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_new_due bigint;
  v_cleared_rides integer;
  v_new_unpaid_rides integer;
  v_new_blocked boolean;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');

  IF v_order_id IS NULL OR v_payment_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID, payment ID, and positive amount are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settlement
  FROM public.rider_commission_settlements
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Commission settlement order not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_settlement.status = 'captured' THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'settlement', to_jsonb(v_settlement)
    );
  END IF;

  IF p_amount_paise IS DISTINCT FROM v_settlement.amount_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Captured amount does not match commission settlement order amount.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_settlement.rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked rider not found.'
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

  UPDATE public.rider_commission_settlements
  SET
    status = 'captured',
    razorpay_payment_id = v_payment_id,
    paid_at = now(),
    failure_reason = NULL,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_settlement.id
  RETURNING * INTO v_updated_settlement;

  v_new_due := GREATEST(0::bigint, v_rider.commission_due_paise - v_settlement.amount_paise);

  IF v_new_due = 0 THEN
    v_cleared_rides := v_rider.unpaid_cash_rides_count;
    v_new_unpaid_rides := 0;
    v_new_blocked := false;
  ELSE
    v_cleared_rides := LEAST(v_rider.unpaid_cash_rides_count, v_settlement.rides_covered_count);
    v_new_unpaid_rides := GREATEST(0, v_rider.unpaid_cash_rides_count - v_cleared_rides);
    v_new_blocked := (v_new_unpaid_rides >= v_settings.max_unpaid_cash_rides AND v_new_due > 0);
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    commission_due_paise = v_new_due,
    unpaid_cash_rides_count = v_new_unpaid_rides,
    is_dues_blocked = v_new_blocked,
    last_commission_settled_at = now()
  WHERE id = v_rider.id;

  IF v_new_due = 0 THEN
    UPDATE public.bookings
    SET commission_settled = true
    WHERE assigned_rider_id = v_rider.id
      AND payment_method = 'cash'
      AND status = 'completed'
      AND commission_settled = false;
  END IF;

  INSERT INTO public.rider_commission_ledger (
    rider_id,
    settlement_id,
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
    v_settlement.id,
    'settlement_payment',
    -v_settlement.amount_paise,
    0,
    -v_cleared_rides,
    v_new_due,
    v_new_unpaid_rides,
    'Rider commission dues settled via Razorpay'
  );

  RETURN jsonb_build_object(
    'already_processed', false,
    'settlement', to_jsonb(v_updated_settlement),
    'rider_dues', jsonb_build_object(
      'commission_due_paise', v_new_due,
      'unpaid_cash_rides_count', v_new_unpaid_rides,
      'is_dues_blocked', v_new_blocked
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_commission_payment_capture(text, text, bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_commission_payment_capture(text, text, bigint, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.settle_commission_payment_failure (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_commission_payment_failure(
  p_razorpay_order_id text,
  p_razorpay_payment_id text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_order_id text;
  v_clean_payment_id text;
  v_clean_reason text;
  v_settlement public.rider_commission_settlements%ROWTYPE;
  v_updated_settlement public.rider_commission_settlements%ROWTYPE;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  IF v_order_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settlement
  FROM public.rider_commission_settlements
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Commission settlement order not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_settlement.status = 'captured' THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'ignored_after_capture', true,
      'settlement', to_jsonb(v_settlement)
    );
  END IF;

  v_clean_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');
  v_clean_reason := COALESCE(NULLIF(trim(COALESCE(p_failure_reason, '')), ''), 'Payment failed');

  UPDATE public.rider_commission_settlements
  SET
    status = 'failed',
    razorpay_payment_id = COALESCE(v_clean_payment_id, razorpay_payment_id),
    failure_reason = v_clean_reason,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_settlement.id
  RETURNING * INTO v_updated_settlement;

  RETURN jsonb_build_object(
    'already_processed', false,
    'settlement', to_jsonb(v_updated_settlement)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_commission_payment_failure(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_commission_payment_failure(text, text, text, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.settle_donation_capture (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_donation_capture(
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
  v_donation public.donations%ROWTYPE;
  v_updated_donation public.donations%ROWTYPE;
  v_seq bigint;
  v_year text;
  v_prefix text;
  v_receipt_number text;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  v_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');

  IF v_order_id IS NULL OR v_payment_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID, payment ID, and positive amount are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_donation
  FROM public.donations
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Donation order not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_donation.status = 'captured' THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'donation', to_jsonb(v_donation),
      'receipt_number', v_donation.receipt_number
    );
  END IF;

  IF p_amount_paise IS DISTINCT FROM v_donation.amount_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Captured amount does not match donation order amount.'
      USING ERRCODE = 'P0001';
  END IF;

  v_seq := nextval('public.donation_receipt_seq');
  v_year := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY');
  v_prefix := CASE WHEN v_donation.requires_80g THEN 'DF-80G-' ELSE 'DF-DON-' END;
  v_receipt_number := v_prefix || v_year || '-' || lpad(v_seq::text, 6, '0');

  UPDATE public.donations
  SET
    status = 'captured',
    razorpay_payment_id = v_payment_id,
    receipt_number = v_receipt_number,
    receipt_issued_at = now(),
    captured_at = now(),
    failure_reason = NULL,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_donation.id
  RETURNING * INTO v_updated_donation;

  RETURN jsonb_build_object(
    'already_processed', false,
    'donation', to_jsonb(v_updated_donation),
    'receipt_number', v_receipt_number
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_donation_capture(text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_donation_capture(text, text, integer, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. RPC: public.settle_donation_failure (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.settle_donation_failure(
  p_razorpay_order_id text,
  p_razorpay_payment_id text DEFAULT NULL,
  p_failure_reason text DEFAULT NULL,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_order_id text;
  v_clean_payment_id text;
  v_clean_reason text;
  v_donation public.donations%ROWTYPE;
  v_updated_donation public.donations%ROWTYPE;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');
  IF v_order_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Razorpay order ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_donation
  FROM public.donations
  WHERE razorpay_order_id = v_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Donation order not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_donation.status = 'captured' THEN
    RETURN jsonb_build_object(
      'already_processed', true,
      'ignored_after_capture', true,
      'donation', to_jsonb(v_donation)
    );
  END IF;

  v_clean_payment_id := NULLIF(trim(COALESCE(p_razorpay_payment_id, '')), '');
  v_clean_reason := COALESCE(NULLIF(trim(COALESCE(p_failure_reason, '')), ''), 'Payment failed');

  UPDATE public.donations
  SET
    status = 'failed',
    razorpay_payment_id = COALESCE(v_clean_payment_id, razorpay_payment_id),
    failure_reason = v_clean_reason,
    raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)
  WHERE id = v_donation.id
  RETURNING * INTO v_updated_donation;

  RETURN jsonb_build_object(
    'already_processed', false,
    'donation', to_jsonb(v_updated_donation)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.settle_donation_failure(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_donation_failure(text, text, text, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 8. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 5 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
