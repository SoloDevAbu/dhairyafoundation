-- ============================================================================
-- Phase 13, Migration 3 (Task 13.3): Centralized V2 Driver Eligibility,
-- Request Availability Toggle & Revocation Enforcement
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Update `get_my_session_context()` to Expose `approved_portrait_id`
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
        'approved_portrait_id', v_rider.approved_portrait_id,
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
-- 2. Canonical V2 Profile & Dues Eligibility Predicate
--    Leaves calendar/slot checks gated until Phase 14.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_driver_v2_profile_eligible(
  p_rider_id uuid,
  p_require_requests_enabled boolean DEFAULT true
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    JOIN public.service_settings s ON s.id = 1
    JOIN public.driver_portraits dp ON dp.id = r.approved_portrait_id
    JOIN public.ambulances a ON a.rider_id = r.id
      AND a.is_primary = true
      AND a.review_status = 'approved'
    JOIN public.ambulance_photos ap ON ap.ambulance_id = a.id
      AND ap.rider_id = r.id
      AND ap.is_current = true
      AND ap.review_status = 'approved'
    WHERE r.id = p_rider_id
      AND p.account_status = 'active'
      AND r.approval_status = 'approved'
      AND (NOT p_require_requests_enabled OR r.requests_enabled = true)
      AND r.is_dues_blocked = false
      AND r.unpaid_cash_rides_count < s.max_unpaid_cash_rides
      AND r.rate_paise_per_km IS NOT NULL
      AND r.rate_paise_per_km > 0
      AND dp.rider_id = r.id
      AND dp.is_current = true
      AND dp.review_status = 'approved'
      AND NOT EXISTS (
        SELECT 1
        FROM public.ambulance_facility_assignments afa
        WHERE afa.ambulance_id = a.id
          AND afa.verification_status <> 'verified'
      )
      AND EXISTS (
        SELECT 1
        FROM public.driver_service_locations dsl
        JOIN public.service_cities sc ON sc.id = dsl.city_id
        WHERE dsl.rider_id = r.id
          AND dsl.approval_status = 'approved'
          AND dsl.is_active = true
          AND sc.is_active = true
      )
      AND (
        SELECT count(*)
        FROM unnest(ARRAY[
          'driving_license',
          'aadhaar_or_id',
          'vehicle_rc',
          'vehicle_insurance',
          'ambulance_permit'
        ]::public.rider_document_type[]) AS req_type
        WHERE EXISTS (
          SELECT 1
          FROM (
            SELECT rd.verification_status
            FROM public.rider_documents rd
            WHERE rd.rider_id = r.id
              AND rd.document_type = req_type
            ORDER BY rd.created_at DESC, rd.id DESC
            LIMIT 1
          ) latest_doc
          WHERE latest_doc.verification_status = 'verified'
        )
      ) = 5
  );
$$;

REVOKE ALL ON FUNCTION public.is_driver_v2_profile_eligible(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_driver_v2_profile_eligible(uuid, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.get_driver_v2_eligibility(p_rider_id uuid DEFAULT NULL)
--    Actionable V2 eligibility breakdown (separate from Phase 4 legacy RPC).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_driver_v2_eligibility(
  p_rider_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_caller_id uuid;
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_primary_ambulance public.ambulances%ROWTYPE;
  v_has_primary_ambulance boolean := false;

  v_account_active boolean;
  v_driver_approved boolean;
  v_within_cash_dues_limit boolean;
  v_kyc_documents_verified boolean;
  v_portrait_approved boolean;
  v_primary_ambulance_approved boolean;
  v_ambulance_photo_approved boolean;
  v_facilities_verified boolean;
  v_service_city_approved boolean;
  v_rate_configured boolean;
  v_requests_enabled boolean;

  v_req_doc_types text[] := ARRAY[
    'driving_license',
    'aadhaar_or_id',
    'vehicle_rc',
    'vehicle_insurance',
    'ambulance_permit'
  ];
  v_doc_type text;
  v_latest_doc_status public.document_verification_status;
  v_missing_or_unverified_docs text[] := ARRAY[]::text[];
  v_blocking_reasons text[] := ARRAY[]::text[];
  v_is_eligible_for_requests boolean;
  v_is_currently_receiving_requests boolean;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_caller_id := auth.uid();

  IF NOT v_is_service_role AND v_caller_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_rider_id IS NULL THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID is required when called without a user session.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_caller_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver profile not found.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = p_rider_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_is_service_role
       AND v_rider.user_id <> v_caller_id
       AND NOT public.auth_is_admin()
    THEN
      RAISE EXCEPTION '[FORBIDDEN] You do not have permission to inspect another driver''s eligibility.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_rider.user_id;
  SELECT * INTO v_settings FROM public.service_settings WHERE id = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_account_active := (v_profile.account_status = 'active');
  v_driver_approved := (v_rider.approval_status = 'approved');
  v_within_cash_dues_limit := (
    v_rider.is_dues_blocked = false
    AND v_rider.unpaid_cash_rides_count < v_settings.max_unpaid_cash_rides
  );

  FOREACH v_doc_type IN ARRAY v_req_doc_types LOOP
    v_latest_doc_status := NULL;
    SELECT rd.verification_status
    INTO v_latest_doc_status
    FROM public.rider_documents rd
    WHERE rd.rider_id = v_rider.id
      AND rd.document_type = v_doc_type::public.rider_document_type
    ORDER BY rd.created_at DESC, rd.id DESC
    LIMIT 1;

    IF v_latest_doc_status IS DISTINCT FROM 'verified'::public.document_verification_status THEN
      v_missing_or_unverified_docs := array_append(v_missing_or_unverified_docs, v_doc_type);
    END IF;
  END LOOP;
  v_kyc_documents_verified := (COALESCE(array_length(v_missing_or_unverified_docs, 1), 0) = 0);

  v_portrait_approved := (
    v_rider.approved_portrait_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.driver_portraits dp
      WHERE dp.id = v_rider.approved_portrait_id
        AND dp.rider_id = v_rider.id
        AND dp.is_current = true
        AND dp.review_status = 'approved'
    )
  );

  SELECT *
  INTO v_primary_ambulance
  FROM public.ambulances a
  WHERE a.rider_id = v_rider.id
    AND a.is_primary = true
  ORDER BY (a.review_status = 'approved') DESC, a.created_at DESC
  LIMIT 1;
  v_has_primary_ambulance := FOUND;

  v_primary_ambulance_approved := (
    v_has_primary_ambulance
    AND v_primary_ambulance.review_status = 'approved'
  );

  v_ambulance_photo_approved := (
    v_has_primary_ambulance
    AND EXISTS (
      SELECT 1
      FROM public.ambulance_photos ap
      WHERE ap.ambulance_id = v_primary_ambulance.id
        AND ap.rider_id = v_rider.id
        AND ap.is_current = true
        AND ap.review_status = 'approved'
    )
  );

  v_facilities_verified := (
    v_has_primary_ambulance
    AND NOT EXISTS (
      SELECT 1
      FROM public.ambulance_facility_assignments afa
      WHERE afa.ambulance_id = v_primary_ambulance.id
        AND afa.verification_status <> 'verified'
    )
  );

  v_service_city_approved := EXISTS (
    SELECT 1
    FROM public.driver_service_locations dsl
    JOIN public.service_cities sc ON sc.id = dsl.city_id
    WHERE dsl.rider_id = v_rider.id
      AND dsl.approval_status = 'approved'
      AND dsl.is_active = true
      AND sc.is_active = true
  );

  v_rate_configured := (
    v_rider.rate_paise_per_km IS NOT NULL
    AND v_rider.rate_paise_per_km > 0
  );

  v_requests_enabled := v_rider.requests_enabled;

  IF NOT v_account_active THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'ACCOUNT_SUSPENDED');
  END IF;
  IF v_rider.approval_status = 'suspended' THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'DRIVER_SUSPENDED');
  ELSIF NOT v_driver_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'DRIVER_NOT_APPROVED');
  END IF;
  IF NOT v_within_cash_dues_limit THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'COMMISSION_DUES_LIMIT_REACHED');
  END IF;
  IF NOT v_kyc_documents_verified THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'KYC_DOCUMENTS_INCOMPLETE');
  END IF;
  IF NOT v_portrait_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'PORTRAIT_NOT_APPROVED');
  END IF;
  IF NOT v_primary_ambulance_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'AMBULANCE_NOT_APPROVED');
  END IF;
  IF NOT v_ambulance_photo_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'AMBULANCE_PHOTO_NOT_APPROVED');
  END IF;
  IF NOT v_facilities_verified THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'FACILITIES_NOT_VERIFIED');
  END IF;
  IF NOT v_service_city_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'SERVICE_CITY_NOT_APPROVED');
  END IF;
  IF NOT v_rate_configured THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RATE_NOT_SET');
  END IF;

  v_is_eligible_for_requests := (
    v_account_active
    AND v_driver_approved
    AND v_within_cash_dues_limit
    AND v_kyc_documents_verified
    AND v_portrait_approved
    AND v_primary_ambulance_approved
    AND v_ambulance_photo_approved
    AND v_facilities_verified
    AND v_service_city_approved
    AND v_rate_configured
  );

  IF NOT v_requests_enabled THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'REQUESTS_DISABLED');
  END IF;

  v_is_currently_receiving_requests := (
    v_is_eligible_for_requests
    AND v_requests_enabled
  );

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'is_eligible_for_requests', v_is_eligible_for_requests,
    'is_currently_receiving_requests', v_is_currently_receiving_requests,
    'requests_enabled', v_requests_enabled,
    'calendar_gated_until_phase_14', true,
    'checks', jsonb_build_object(
      'account_active', v_account_active,
      'driver_approved', v_driver_approved,
      'within_cash_dues_limit', v_within_cash_dues_limit,
      'kyc_documents_verified', v_kyc_documents_verified,
      'portrait_approved', v_portrait_approved,
      'primary_ambulance_approved', v_primary_ambulance_approved,
      'ambulance_photo_approved', v_ambulance_photo_approved,
      'facilities_verified', v_facilities_verified,
      'service_city_approved', v_service_city_approved,
      'rate_configured', v_rate_configured,
      'requests_enabled', v_requests_enabled
    ),
    'missing_or_unverified_documents', to_jsonb(v_missing_or_unverified_docs),
    'dues_summary', jsonb_build_object(
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
      'commission_due_paise', v_rider.commission_due_paise,
      'is_dues_blocked', v_rider.is_dues_blocked
    ),
    'blocking_reasons', to_jsonb(v_blocking_reasons)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_driver_v2_eligibility(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_driver_v2_eligibility(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.set_request_availability(p_enabled boolean)
--    Toggles `riders.requests_enabled` (default false). Enforces active user,
--    approved driver, dues cap (`COMMISSION_DUES_LIMIT_REACHED`), and complete
--    verified profile/docs/assets/vehicle/facilities/city/rate (`DRIVER_INELIGIBLE`).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_request_availability(
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_eligibility jsonb;
  v_checks jsonb;
  v_reasons text[];
  v_prereq_reasons text[];
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_enabled IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_enabled boolean flag is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_enabled = false THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);
    UPDATE public.riders
    SET requests_enabled = false
    WHERE id = v_rider.id;

    RETURN public.get_driver_v2_eligibility(v_rider.id);
  END IF;

  v_eligibility := public.get_driver_v2_eligibility(v_rider.id);
  v_checks := v_eligibility -> 'checks';

  SELECT COALESCE(array_agg(r), ARRAY[]::text[])
  INTO v_reasons
  FROM jsonb_array_elements_text(v_eligibility -> 'blocking_reasons') AS r;

  IF NOT COALESCE((v_checks ->> 'account_active')::boolean, false) THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT COALESCE((v_checks ->> 'within_cash_dues_limit')::boolean, false) THEN
    RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending cash-ride commission dues before enabling ambulance requests.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT COALESCE((v_eligibility ->> 'is_eligible_for_requests')::boolean, false) THEN
    SELECT COALESCE(array_agg(x), ARRAY[]::text[])
    INTO v_prereq_reasons
    FROM unnest(v_reasons) AS x
    WHERE x <> 'REQUESTS_DISABLED';

    RAISE EXCEPTION '[DRIVER_INELIGIBLE] Driver is not eligible to enable requests: %.', array_to_string(v_prereq_reasons, ', ')
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);
  UPDATE public.riders
  SET requests_enabled = true
  WHERE id = v_rider.id;

  RETURN public.get_driver_v2_eligibility(v_rider.id);
END;
$$;

REVOKE ALL ON FUNCTION public.set_request_availability(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_request_availability(boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Enforce Revocation / Suspension Side-Effects on `requests_enabled`
--    Without Deleting History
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
     AND (p_approval_status <> 'suspended' OR (v_rider.is_online = false AND v_rider.requests_enabled = false))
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
    END,
    requests_enabled = CASE
      WHEN p_approval_status = 'suspended' THEN false
      ELSE requests_enabled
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
      'is_online', v_rider.is_online,
      'requests_enabled', v_rider.requests_enabled
    ),
    p_after_state := jsonb_build_object(
      'approval_status', v_updated_rider.approval_status,
      'suspension_reason', v_updated_rider.suspension_reason,
      'is_online', v_updated_rider.is_online,
      'requests_enabled', v_updated_rider.requests_enabled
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

  -- Force any linked rider offline and disable new V2 requests when suspended or deactivated.
  IF p_status IN ('suspended', 'deactivated') THEN
    UPDATE public.riders
    SET
      is_online = false,
      requests_enabled = false
    WHERE user_id = p_target_user_id
      AND (is_online = true OR requests_enabled = true);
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

  IF p_status = 'rejected' THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);
    UPDATE public.riders
    SET requests_enabled = false
    WHERE id = v_doc.rider_id
      AND requests_enabled = true;
  END IF;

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

  RAISE NOTICE 'Phase 13 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
