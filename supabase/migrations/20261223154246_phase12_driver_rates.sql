-- ============================================================================
-- Phase 12, Migration 3 (Task 12.3): Individual Driver Per-KM Rates
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Add Positive Integer rate_paise_per_km to public.riders
-- ----------------------------------------------------------------------------
ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS rate_paise_per_km integer CHECK (
    rate_paise_per_km IS NULL OR rate_paise_per_km > 0
  );

-- ----------------------------------------------------------------------------
-- 2. Extend guard_rider_protected_columns() to Protect rate_paise_per_km
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_rider_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );

  IF current_setting('app.bypass_column_guard', true) = 'on'
     OR current_user = 'service_role'
     OR v_jwt_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role IS NULL)
  THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.unpaid_cash_rides_count IS DISTINCT FROM OLD.unpaid_cash_rides_count
     OR NEW.commission_due_paise IS DISTINCT FROM OLD.commission_due_paise
     OR NEW.online_earnings_payable_paise IS DISTINCT FROM OLD.online_earnings_payable_paise
     OR NEW.is_dues_blocked IS DISTINCT FROM OLD.is_dues_blocked
     OR NEW.last_commission_settled_at IS DISTINCT FROM OLD.last_commission_settled_at
     OR NEW.requests_enabled IS DISTINCT FROM OLD.requests_enabled
     OR NEW.rate_paise_per_km IS DISTINCT FROM OLD.rate_paise_per_km
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider governance, rate, and commission columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Update get_my_session_context() to Include rate_paise_per_km
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. RPC: public.update_driver_rate(p_rate_paise_per_km, p_idempotency_key)
--    Permits pending applicants and active drivers to set their positive
--    per-km rate in integer paise; blocks suspended and cross-driver edits.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_driver_rate(
  p_rate_paise_per_km integer,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_updated public.riders%ROWTYPE;
  v_request_hash text;
  v_idem_row record;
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

  IF p_rate_paise_per_km IS NULL
     OR p_rate_paise_per_km <= 0
     OR p_rate_paise_per_km > 10000000
  THEN
    RAISE EXCEPTION '[INVALID_RATE] Driver rate must be a positive integer between 1 and 10000000 paise per kilometre.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Allocate owned pending rider identity on first draft without granting privileges.
  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);

    INSERT INTO public.riders (
      user_id,
      approval_status,
      is_online,
      requests_enabled
    )
    VALUES (
      v_user_id,
      'pending',
      false,
      false
    )
    ON CONFLICT (user_id) DO NOTHING;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_user_id
    FOR UPDATE;
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot update their rate.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object('rate_paise_per_km', p_rate_paise_per_km)::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'update_driver_rate'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < now();

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'update_driver_rate'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different rate payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET rate_paise_per_km = p_rate_paise_per_km
  WHERE id = v_rider.id
  RETURNING * INTO v_updated;

  v_result := jsonb_build_object(
    'rider_id', v_updated.id,
    'rate_paise_per_km', v_updated.rate_paise_per_km,
    'approval_status', v_updated.approval_status,
    'requests_enabled', v_updated.requests_enabled,
    'updated_at', v_updated.updated_at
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
      'update_driver_rate',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_driver_rate(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_driver_rate(integer, uuid) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 12 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
