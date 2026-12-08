-- ============================================================================
-- Phase 3, Migration 1: Auth Sync, Profile Column Hardening & Account RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden guard_profile_protected_columns()
--    Prevents direct client updates to identity mirror columns (id, email, phone)
--    in addition to RBAC/status columns (role, account_status, status_reason).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_protected_columns()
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

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.status_reason IS DISTINCT FROM OLD.status_reason
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected profile columns (id, email, phone, role, account_status, status_reason) cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Sync auth.users email/phone updates (e.g., identity linking) to profiles
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_auth_user_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_email text;
  v_phone text;
BEGIN
  v_email := NULLIF(lower(trim(COALESCE(NEW.email, ''))), '');
  v_phone := NULLIF(regexp_replace(trim(COALESCE(NEW.phone, '')), '[\s\-()]', '', 'g'), '');

  IF v_phone IS NOT NULL AND left(v_phone, 1) <> '+' THEN
    v_phone := '+' || v_phone;
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.profiles
  SET
    email = v_email,
    phone = v_phone
  WHERE id = NEW.id
    AND (
      email IS DISTINCT FROM v_email
      OR phone IS DISTINCT FROM v_phone
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, phone ON auth.users
  FOR EACH ROW
  WHEN (NEW.email IS DISTINCT FROM OLD.email OR NEW.phone IS DISTINCT FROM OLD.phone)
  EXECUTE FUNCTION public.handle_auth_user_updated();

-- ----------------------------------------------------------------------------
-- 3. RPC: public.get_my_session_context()
--    Returns profile, account_status, role, and optional rider summary in 1 call.
--    Intentionally permits suspended/deactivated authenticated users so clients
--    can read account_status and status_reason.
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
        'subscription_status', v_rider.subscription_status,
        'subscription_valid_until', v_rider.subscription_valid_until,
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
-- 4. RPC: public.admin_update_account_status(target_user_id, status, reason)
--    Suspends, deactivates, or reactivates a user/rider with audit logging.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_account_status(
  p_target_user_id uuid,
  p_status public.account_status,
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
  v_clean_reason text;
  v_next_reason text;
  v_target public.profiles%ROWTYPE;
  v_updated public.profiles%ROWTYPE;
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
    v_actor_role := 'service_role';
  END IF;

  IF p_target_user_id IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Target user ID and account status are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_actor_id IS NOT NULL AND p_target_user_id = v_actor_id AND p_status <> 'active' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Administrators cannot suspend or deactivate their own account.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_status IN ('suspended', 'deactivated') AND v_clean_reason IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A reason is required when suspending or deactivating an account.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_reason := CASE
    WHEN p_status = 'active' THEN NULL
    ELSE v_clean_reason
  END;

  SELECT *
  INTO v_target
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Target user profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Idempotent no-op if target already matches desired state.
  IF v_target.account_status = p_status
     AND v_target.status_reason IS NOT DISTINCT FROM v_next_reason
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'id', v_target.id,
      'account_status', v_target.account_status,
      'status_reason', v_target.status_reason,
      'updated_at', v_target.updated_at,
      'audit_log_id', NULL
    );
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.profiles
  SET
    account_status = p_status,
    status_reason = v_next_reason
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  -- Force any linked rider offline when account is suspended or deactivated.
  IF p_status IN ('suspended', 'deactivated') THEN
    UPDATE public.riders
    SET is_online = false
    WHERE user_id = p_target_user_id
      AND is_online = true;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'account_status_updated',
    p_entity_type := 'profile',
    p_entity_id := p_target_user_id,
    p_before_state := jsonb_build_object(
      'account_status', v_target.account_status,
      'status_reason', v_target.status_reason
    ),
    p_after_state := jsonb_build_object(
      'account_status', v_updated.account_status,
      'status_reason', v_updated.status_reason
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'updated', true,
    'id', v_updated.id,
    'account_status', v_updated.account_status,
    'status_reason', v_updated.status_reason,
    'updated_at', v_updated.updated_at,
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text) TO authenticated, service_role;
