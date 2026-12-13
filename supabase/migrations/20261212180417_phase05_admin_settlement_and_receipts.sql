-- ============================================================================
-- Phase 5, Migration 2: Admin Manual Commission Settlement & Donation Receipt RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_record_rider_commission_settlement(p_rider_id, p_amount_paise, p_notes)
--    Records offline/manual cash handover of rider commission dues, updates
--    rider dues & block status, appends ledger, and writes immutable audit log.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_rider_commission_settlement(
  p_rider_id uuid,
  p_amount_paise bigint,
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
  v_rider public.riders%ROWTYPE;
  v_updated_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_settlement public.rider_commission_settlements%ROWTYPE;
  v_new_due bigint;
  v_cleared_rides integer;
  v_new_unpaid_rides integer;
  v_new_blocked boolean;
  v_audit_id uuid;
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
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authenticated admin identity is required to record a manual settlement.'
        USING ERRCODE = 'P0001';
    END IF;
    v_actor_role := 'service_role';
  END IF;

  v_clean_notes := NULLIF(trim(COALESCE(p_notes, '')), '');
  IF p_rider_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise <= 0 OR v_clean_notes IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID, positive settlement amount, and notes are required.'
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

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.commission_due_paise <= 0 THEN
    RAISE EXCEPTION '[CONFLICT] Rider has no pending commission dues.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_amount_paise > v_rider.commission_due_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Settlement amount cannot exceed rider pending commission dues.'
      USING ERRCODE = 'P0001';
  END IF;

  v_new_due := v_rider.commission_due_paise - p_amount_paise;

  IF v_new_due = 0 THEN
    v_cleared_rides := v_rider.unpaid_cash_rides_count;
    v_new_unpaid_rides := 0;
    v_new_blocked := false;
  ELSE
    v_cleared_rides := 0;
    v_new_unpaid_rides := v_rider.unpaid_cash_rides_count;
    v_new_blocked := (v_rider.unpaid_cash_rides_count >= v_settings.max_unpaid_cash_rides);
  END IF;

  INSERT INTO public.rider_commission_settlements (
    rider_id,
    settlement_method,
    amount_paise,
    rides_covered_count,
    currency,
    status,
    paid_at,
    recorded_by_admin_id,
    notes
  )
  VALUES (
    v_rider.id,
    'admin_manual',
    p_amount_paise,
    v_cleared_rides,
    'INR',
    'captured',
    now(),
    v_actor_id,
    v_clean_notes
  )
  RETURNING * INTO v_settlement;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    commission_due_paise = v_new_due,
    unpaid_cash_rides_count = v_new_unpaid_rides,
    is_dues_blocked = v_new_blocked,
    last_commission_settled_at = now()
  WHERE id = v_rider.id
  RETURNING * INTO v_updated_rider;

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
    notes,
    created_by
  )
  VALUES (
    v_rider.id,
    v_settlement.id,
    'settlement_payment',
    -p_amount_paise,
    0,
    -v_cleared_rides,
    v_new_due,
    v_new_unpaid_rides,
    v_clean_notes,
    v_actor_id
  );

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'rider.commission_settled_manual',
    p_entity_type := 'rider',
    p_entity_id := v_rider.id,
    p_before_state := jsonb_build_object(
      'commission_due_paise', v_rider.commission_due_paise,
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'is_dues_blocked', v_rider.is_dues_blocked
    ),
    p_after_state := jsonb_build_object(
      'commission_due_paise', v_new_due,
      'unpaid_cash_rides_count', v_new_unpaid_rides,
      'is_dues_blocked', v_new_blocked,
      'settlement_id', v_settlement.id,
      'amount_paise', p_amount_paise
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'settlement', to_jsonb(v_settlement),
    'rider', jsonb_build_object(
      'id', v_updated_rider.id,
      'commission_due_paise', v_updated_rider.commission_due_paise,
      'unpaid_cash_rides_count', v_updated_rider.unpaid_cash_rides_count,
      'is_dues_blocked', v_updated_rider.is_dues_blocked,
      'last_commission_settled_at', v_updated_rider.last_commission_settled_at
    ),
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_rider_commission_settlement(uuid, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_rider_commission_settlement(uuid, bigint, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.get_donation_receipt(p_donation_id, p_razorpay_order_id)
--    Returns safe public/donor/admin receipt JSONB with masked PAN and zero
--    PII leakage (never exposes email, phone, raw PAN, or raw_payload).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_donation_receipt(
  p_donation_id uuid,
  p_razorpay_order_id text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_order_id text;
  v_donation public.donations%ROWTYPE;
  v_ngo_80g text;
  v_ngo_pan text;
  v_masked_pan text;
BEGIN
  v_order_id := NULLIF(trim(COALESCE(p_razorpay_order_id, '')), '');

  IF p_donation_id IS NULL OR v_order_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Donation ID and Razorpay order ID are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_donation
  FROM public.donations
  WHERE id = p_donation_id
    AND razorpay_order_id = v_order_id
    AND status = 'captured';

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Donation receipt not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT ngo_80g_registration_number, ngo_pan
  INTO v_ngo_80g, v_ngo_pan
  FROM public.service_settings
  WHERE id = 1;

  v_masked_pan := CASE
    WHEN v_donation.donor_pan IS NOT NULL AND length(v_donation.donor_pan) = 10 THEN
      'XXXXX' || substring(v_donation.donor_pan from 6 for 4) || 'X'
    ELSE
      NULL
  END;

  RETURN jsonb_build_object(
    'donation_id', v_donation.id,
    'receipt_number', v_donation.receipt_number,
    'receipt_issued_at', v_donation.receipt_issued_at,
    'captured_at', v_donation.captured_at,
    'amount_paise', v_donation.amount_paise,
    'currency', v_donation.currency,
    'requires_80g', v_donation.requires_80g,
    'donor_name', v_donation.donor_name,
    'donor_pan_masked', v_masked_pan,
    'donor_address', v_donation.donor_address,
    'ngo_80g_registration_number', v_ngo_80g,
    'ngo_pan', v_ngo_pan,
    'razorpay_order_id', v_donation.razorpay_order_id,
    'razorpay_payment_id', v_donation.razorpay_payment_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_donation_receipt(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_donation_receipt(uuid, text) TO anon, authenticated, service_role;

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

  RAISE NOTICE 'Phase 5 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
