-- ============================================================================
-- Phase 4, Migration 3: Audited Admin Rider Management RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_review_rider_application(...)
--    Approves or rejects a pending rider application, links/upserts riders,
--    and records an immutable audit log entry.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_rider_application(
  p_application_id uuid,
  p_decision public.rider_approval_status,
  p_reason text DEFAULT NULL,
  p_linked_user_id uuid DEFAULT NULL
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
  v_app public.rider_applications%ROWTYPE;
  v_updated_app public.rider_applications%ROWTYPE;
  v_target_user_id uuid;
  v_target_profile public.profiles%ROWTYPE;
  v_rider public.riders%ROWTYPE;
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

  IF p_application_id IS NULL
     OR p_decision IS NULL
     OR p_decision NOT IN ('approved', 'rejected')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Application ID and valid decision (approved or rejected) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_decision = 'rejected' AND (v_clean_reason IS NULL OR length(v_clean_reason) < 3) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A rejection reason (at least 3 characters) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_app
  FROM public.rider_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider application not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Rider application has already been reviewed (%).', v_app.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app.user_id IS NOT NULL
     AND p_linked_user_id IS NOT NULL
     AND p_linked_user_id <> v_app.user_id
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Cannot relink an already-owned rider application to a different user.'
      USING ERRCODE = 'P0001';
  END IF;

  v_target_user_id := COALESCE(v_app.user_id, p_linked_user_id);

  IF p_decision = 'approved' THEN
    IF v_target_user_id IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A linked user account (p_linked_user_id) is required to approve a public application.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_target_profile
    FROM public.profiles
    WHERE id = v_target_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Linked user profile not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_target_profile.account_status <> 'active' THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Cannot approve a rider whose user account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.rider_applications
  SET
    user_id = COALESCE(user_id, v_target_user_id),
    status = p_decision,
    reviewed_by = v_actor_id,
    reviewed_at = now(),
    rejection_reason = CASE WHEN p_decision = 'rejected' THEN v_clean_reason ELSE NULL END
  WHERE id = v_app.id
  RETURNING * INTO v_updated_app;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  IF p_decision = 'approved' THEN
    INSERT INTO public.riders (
      user_id,
      application_id,
      approval_status,
      approved_by,
      approved_at,
      suspension_reason,
      vehicle_number,
      vehicle_type,
      driving_license_number,
      is_online
    )
    VALUES (
      v_target_user_id,
      v_app.id,
      'approved',
      v_actor_id,
      now(),
      NULL,
      v_app.vehicle_number,
      v_app.vehicle_type,
      v_app.driving_license_number,
      false
    )
    ON CONFLICT (user_id) DO UPDATE SET
      application_id = EXCLUDED.application_id,
      approval_status = 'approved',
      approved_by = EXCLUDED.approved_by,
      approved_at = EXCLUDED.approved_at,
      suspension_reason = NULL,
      vehicle_number = EXCLUDED.vehicle_number,
      vehicle_type = EXCLUDED.vehicle_type,
      driving_license_number = EXCLUDED.driving_license_number
    RETURNING * INTO v_rider;
  ELSIF v_target_user_id IS NOT NULL THEN
    UPDATE public.riders
    SET
      approval_status = 'rejected',
      is_online = false
    WHERE user_id = v_target_user_id
      AND approval_status <> 'approved'
    RETURNING * INTO v_rider;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := CASE
      WHEN p_decision = 'approved' THEN 'rider.application_approved'
      ELSE 'rider.application_rejected'
    END,
    p_entity_type := 'rider_application',
    p_entity_id := v_app.id,
    p_before_state := jsonb_build_object(
      'status', v_app.status,
      'user_id', v_app.user_id
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_app.status,
      'user_id', v_updated_app.user_id,
      'rider_id', v_rider.id
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'application', to_jsonb(v_updated_app),
    'rider', CASE WHEN v_rider.id IS NOT NULL THEN to_jsonb(v_rider) ELSE NULL END,
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_rider_application(uuid, public.rider_approval_status, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_rider_application(uuid, public.rider_approval_status, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_verify_rider_document(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_verify_rider_document(
  p_document_id uuid,
  p_status public.document_verification_status,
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
  v_doc public.rider_documents%ROWTYPE;
  v_updated_doc public.rider_documents%ROWTYPE;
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

  IF p_document_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('verified', 'rejected')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Document ID and valid status (verified or rejected) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_status = 'rejected' AND (v_clean_reason IS NULL OR length(v_clean_reason) < 3) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A rejection reason (at least 3 characters) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_reason := CASE
    WHEN p_status = 'verified' THEN NULL
    ELSE v_clean_reason
  END;

  SELECT *
  INTO v_doc
  FROM public.rider_documents
  WHERE id = p_document_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider document not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_doc.verification_status = p_status
     AND v_doc.rejection_reason IS NOT DISTINCT FROM v_next_reason
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'document', to_jsonb(v_doc),
      'audit_log_id', NULL
    );
  END IF;

  UPDATE public.rider_documents
  SET
    verification_status = p_status,
    verified_by = v_actor_id,
    verified_at = now(),
    rejection_reason = v_next_reason
  WHERE id = v_doc.id
  RETURNING * INTO v_updated_doc;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'rider.document_reviewed',
    p_entity_type := 'rider_document',
    p_entity_id := v_doc.id,
    p_before_state := jsonb_build_object(
      'verification_status', v_doc.verification_status,
      'rejection_reason', v_doc.rejection_reason
    ),
    p_after_state := jsonb_build_object(
      'verification_status', v_updated_doc.verification_status,
      'rejection_reason', v_updated_doc.rejection_reason
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'updated', true,
    'document', to_jsonb(v_updated_doc),
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_verify_rider_document(uuid, public.document_verification_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_rider_document(uuid, public.document_verification_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_set_rider_status(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_rider_status(
  p_rider_id uuid,
  p_approval_status public.rider_approval_status,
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
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_updated_rider public.riders%ROWTYPE;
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

  IF p_rider_id IS NULL
     OR p_approval_status IS NULL
     OR p_approval_status NOT IN ('approved', 'suspended')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID and valid approval_status (approved or suspended) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_approval_status = 'suspended' AND (v_clean_reason IS NULL OR length(v_clean_reason) < 3) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A suspension reason (at least 3 characters) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_reason := CASE
    WHEN p_approval_status = 'approved' THEN NULL
    ELSE v_clean_reason
  END;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = p_rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_approval_status = 'approved' THEN
    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = v_rider.user_id;

    IF NOT FOUND OR v_profile.account_status <> 'active' THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Cannot approve a rider whose user account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_rider.approval_status = p_approval_status
     AND v_rider.suspension_reason IS NOT DISTINCT FROM v_next_reason
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'rider', to_jsonb(v_rider),
      'audit_log_id', NULL
    );
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    approval_status = p_approval_status,
    suspension_reason = v_next_reason,
    approved_by = CASE
      WHEN p_approval_status = 'approved' THEN COALESCE(v_actor_id, approved_by)
      ELSE approved_by
    END,
    approved_at = CASE
      WHEN p_approval_status = 'approved' THEN COALESCE(approved_at, now())
      ELSE approved_at
    END,
    is_online = CASE
      WHEN p_approval_status = 'suspended' THEN false
      ELSE is_online
    END
  WHERE id = v_rider.id
  RETURNING * INTO v_updated_rider;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'rider.status_updated',
    p_entity_type := 'rider',
    p_entity_id := v_rider.id,
    p_before_state := jsonb_build_object(
      'approval_status', v_rider.approval_status,
      'suspension_reason', v_rider.suspension_reason,
      'is_online', v_rider.is_online
    ),
    p_after_state := jsonb_build_object(
      'approval_status', v_updated_rider.approval_status,
      'suspension_reason', v_updated_rider.suspension_reason,
      'is_online', v_updated_rider.is_online
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'updated', true,
    'rider', to_jsonb(v_updated_rider),
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_rider_status(uuid, public.rider_approval_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_rider_status(uuid, public.rider_approval_status, text) TO authenticated, service_role;
