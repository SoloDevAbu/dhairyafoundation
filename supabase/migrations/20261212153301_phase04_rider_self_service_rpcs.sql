-- ============================================================================
-- Phase 4, Migration 1: Rate-Limit RPC & Rider Self-Service RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.check_and_increment_rate_limit (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_bucket_key text;
  v_now timestamptz;
  v_window_start timestamptz;
  v_count integer;
  v_retry_after integer;
BEGIN
  v_bucket_key := NULLIF(trim(COALESCE(p_bucket_key, '')), '');

  IF v_bucket_key IS NULL
     OR p_window_seconds IS NULL
     OR p_window_seconds <= 0
     OR p_max_requests IS NULL
     OR p_max_requests <= 0
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rate limit bucket_key, window_seconds, and max_requests must be valid positive values.'
      USING ERRCODE = 'P0001';
  END IF;

  v_now := now();
  v_window_start := to_timestamp(
    floor(extract(epoch FROM v_now) / p_window_seconds) * p_window_seconds
  );

  INSERT INTO public.rate_limits (bucket_key, window_start, request_count)
  VALUES (v_bucket_key, v_window_start, 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET request_count = public.rate_limits.request_count + 1
  RETURNING request_count INTO v_count;

  v_retry_after := GREATEST(
    1,
    ceil(
      extract(
        epoch FROM ((v_window_start + make_interval(secs => p_window_seconds)) - v_now)
      )
    )::integer
  );

  RETURN jsonb_build_object(
    'allowed', v_count <= p_max_requests,
    'current_count', v_count,
    'limit', p_max_requests,
    'retry_after_seconds', v_retry_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.submit_rider_application(...)
--    Authenticated in-app rider application creating/updating rider_applications
--    and pending riders row atomically.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_rider_application(
  p_full_name text,
  p_phone text,
  p_email text DEFAULT NULL,
  p_city_area text DEFAULT NULL,
  p_vehicle_number text DEFAULT NULL,
  p_vehicle_type text DEFAULT NULL,
  p_vehicle_model text DEFAULT NULL,
  p_driving_license_number text DEFAULT NULL,
  p_emergency_contact_phone text DEFAULT NULL,
  p_experience_years smallint DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_full_name text;
  v_phone text;
  v_email text;
  v_city_area text;
  v_vehicle_number text;
  v_vehicle_type text;
  v_vehicle_model text;
  v_driving_license_number text;
  v_emergency_contact_phone text;
  v_notes text;
  v_existing_rider public.riders%ROWTYPE;
  v_has_pending_app boolean := false;
  v_application public.rider_applications%ROWTYPE;
  v_rider public.riders%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.auth_is_active_user() THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  v_full_name := NULLIF(trim(COALESCE(p_full_name, '')), '');
  v_phone := NULLIF(regexp_replace(trim(COALESCE(p_phone, '')), '[\s\-()]', '', 'g'), '');
  IF v_phone ~ '^[6-9]\d{9}$' THEN
    v_phone := '+91' || v_phone;
  ELSIF v_phone ~ '^0[6-9]\d{9}$' THEN
    v_phone := '+91' || substr(v_phone, 2);
  ELSIF v_phone ~ '^91[6-9]\d{9}$' THEN
    v_phone := '+' || v_phone;
  END IF;

  v_email := NULLIF(lower(trim(COALESCE(p_email, ''))), '');
  v_city_area := NULLIF(trim(COALESCE(p_city_area, '')), '');
  v_vehicle_number := NULLIF(upper(trim(COALESCE(p_vehicle_number, ''))), '');
  v_vehicle_type := NULLIF(trim(COALESCE(p_vehicle_type, '')), '');
  v_vehicle_model := NULLIF(trim(COALESCE(p_vehicle_model, '')), '');
  v_driving_license_number := NULLIF(upper(trim(COALESCE(p_driving_license_number, ''))), '');

  v_emergency_contact_phone := NULLIF(
    regexp_replace(trim(COALESCE(p_emergency_contact_phone, '')), '[\s\-()]', '', 'g'),
    ''
  );
  IF v_emergency_contact_phone ~ '^[6-9]\d{9}$' THEN
    v_emergency_contact_phone := '+91' || v_emergency_contact_phone;
  ELSIF v_emergency_contact_phone ~ '^0[6-9]\d{9}$' THEN
    v_emergency_contact_phone := '+91' || substr(v_emergency_contact_phone, 2);
  ELSIF v_emergency_contact_phone ~ '^91[6-9]\d{9}$' THEN
    v_emergency_contact_phone := '+' || v_emergency_contact_phone;
  END IF;

  v_notes := NULLIF(trim(COALESCE(p_notes, '')), '');

  IF v_full_name IS NULL
     OR length(v_full_name) < 2
     OR v_phone IS NULL
     OR v_phone !~ '^\+[1-9]\d{7,14}$'
     OR v_city_area IS NULL
     OR v_vehicle_number IS NULL
     OR v_vehicle_type IS NULL
     OR v_vehicle_type NOT IN ('basic_life_support', 'advanced_life_support', 'patient_transport')
     OR v_driving_license_number IS NULL
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Required rider application fields are missing or invalid.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_emergency_contact_phone IS NOT NULL
     AND v_emergency_contact_phone !~ '^\+[1-9]\d{7,14}$'
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Emergency contact phone must be in valid E.164 format.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_experience_years IS NOT NULL AND (p_experience_years < 0 OR p_experience_years > 60) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Experience years must be between 0 and 60.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Serialize concurrent submissions for this user and guard against approved/suspended states.
  SELECT *
  INTO v_existing_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_rider.approval_status = 'approved' THEN
      RAISE EXCEPTION '[CONFLICT] Rider account is already approved.'
        USING ERRCODE = 'P0001';
    ELSIF v_existing_rider.approval_status = 'suspended' THEN
      RAISE EXCEPTION '[FORBIDDEN] Suspended riders cannot reapply.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.rider_applications ra
    WHERE ra.user_id = v_user_id
      AND ra.status = 'pending'
  )
  INTO v_has_pending_app;

  IF v_has_pending_app THEN
    RAISE EXCEPTION '[CONFLICT] A pending rider application already exists.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.rider_applications (
    user_id,
    full_name,
    phone,
    email,
    city_area,
    vehicle_number,
    vehicle_type,
    driving_license_number,
    experience_years,
    notes,
    status,
    source
  )
  VALUES (
    v_user_id,
    v_full_name,
    v_phone,
    v_email,
    v_city_area,
    v_vehicle_number,
    v_vehicle_type,
    v_driving_license_number,
    p_experience_years,
    v_notes,
    'pending',
    'mobile_app'
  )
  RETURNING * INTO v_application;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  INSERT INTO public.riders (
    user_id,
    application_id,
    approval_status,
    approved_by,
    approved_at,
    suspension_reason,
    vehicle_number,
    vehicle_type,
    vehicle_model,
    driving_license_number,
    emergency_contact_phone,
    is_online
  )
  VALUES (
    v_user_id,
    v_application.id,
    'pending',
    NULL,
    NULL,
    NULL,
    v_vehicle_number,
    v_vehicle_type,
    v_vehicle_model,
    v_driving_license_number,
    v_emergency_contact_phone,
    false
  )
  ON CONFLICT (user_id) DO UPDATE SET
    application_id = EXCLUDED.application_id,
    approval_status = 'pending',
    approved_by = NULL,
    approved_at = NULL,
    suspension_reason = NULL,
    vehicle_number = EXCLUDED.vehicle_number,
    vehicle_type = EXCLUDED.vehicle_type,
    vehicle_model = EXCLUDED.vehicle_model,
    driving_license_number = EXCLUDED.driving_license_number,
    emergency_contact_phone = EXCLUDED.emergency_contact_phone,
    is_online = false
  RETURNING * INTO v_rider;

  RETURN jsonb_build_object(
    'application', to_jsonb(v_application),
    'rider', to_jsonb(v_rider)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_rider_application(text, text, text, text, text, text, text, text, text, smallint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_rider_application(text, text, text, text, text, text, text, text, text, smallint, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.register_rider_document(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_rider_document(
  p_document_type public.rider_document_type,
  p_storage_path text,
  p_mime_type text,
  p_file_size_bytes integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_storage_path text;
  v_mime_type text;
  v_expected_prefix text;
  v_doc public.rider_documents%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.auth_is_active_user() THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider profile not found. Submit a rider application first.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended riders cannot register documents.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_document_type IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Document type is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_storage_path := trim(COALESCE(p_storage_path, ''));
  v_mime_type := lower(trim(COALESCE(p_mime_type, '')));
  v_expected_prefix := v_user_id::text || '/' || p_document_type::text || '/';

  IF v_storage_path = ''
     OR left(v_storage_path, 1) = '/'
     OR position('..' IN v_storage_path) > 0
     OR v_storage_path NOT LIKE (v_expected_prefix || '_%')
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Document storage path must reside within your own folder.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     OR p_file_size_bytes IS NULL
     OR p_file_size_bytes < 1
     OR p_file_size_bytes > 5242880
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid document MIME type or file size (max 5 MB).'
      USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    INSERT INTO public.rider_documents (
      rider_id,
      document_type,
      storage_path,
      mime_type,
      file_size_bytes,
      verification_status
    )
    VALUES (
      v_rider.id,
      p_document_type,
      v_storage_path,
      v_mime_type,
      p_file_size_bytes,
      'pending'
    )
    RETURNING * INTO v_doc;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] A document with this storage path is already registered.'
        USING ERRCODE = 'P0001';
  END;

  RETURN to_jsonb(v_doc);
END;
$$;

REVOKE ALL ON FUNCTION public.register_rider_document(public.rider_document_type, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_rider_document(public.rider_document_type, text, text, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.update_my_rider_profile(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_my_rider_profile(
  p_vehicle_number text DEFAULT NULL,
  p_vehicle_type text DEFAULT NULL,
  p_vehicle_model text DEFAULT NULL,
  p_driving_license_number text DEFAULT NULL,
  p_emergency_contact_phone text DEFAULT NULL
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
  v_vehicle_number text;
  v_vehicle_type text;
  v_vehicle_model text;
  v_driving_license_number text;
  v_emergency_contact_phone text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.auth_is_active_user() THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_vehicle_number IS NULL
     AND p_vehicle_type IS NULL
     AND p_vehicle_model IS NULL
     AND p_driving_license_number IS NULL
     AND p_emergency_contact_phone IS NULL
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] At least one editable rider profile field must be provided.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended riders cannot update rider profile details.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_vehicle_number IS NOT NULL THEN
    v_vehicle_number := NULLIF(upper(trim(p_vehicle_number)), '');
    IF v_vehicle_number IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Vehicle number cannot be empty.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_vehicle_type IS NOT NULL THEN
    v_vehicle_type := NULLIF(trim(p_vehicle_type), '');
    IF v_vehicle_type IS NULL
       OR v_vehicle_type NOT IN ('basic_life_support', 'advanced_life_support', 'patient_transport')
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Invalid vehicle type.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_vehicle_model IS NOT NULL THEN
    v_vehicle_model := NULLIF(trim(p_vehicle_model), '');
  END IF;

  IF p_driving_license_number IS NOT NULL THEN
    v_driving_license_number := NULLIF(upper(trim(p_driving_license_number)), '');
    IF v_driving_license_number IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Driving license number cannot be empty.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_emergency_contact_phone IS NOT NULL THEN
    v_emergency_contact_phone := NULLIF(
      regexp_replace(trim(p_emergency_contact_phone), '[\s\-()]', '', 'g'),
      ''
    );
    IF v_emergency_contact_phone ~ '^[6-9]\d{9}$' THEN
      v_emergency_contact_phone := '+91' || v_emergency_contact_phone;
    ELSIF v_emergency_contact_phone ~ '^0[6-9]\d{9}$' THEN
      v_emergency_contact_phone := '+91' || substr(v_emergency_contact_phone, 2);
    ELSIF v_emergency_contact_phone ~ '^91[6-9]\d{9}$' THEN
      v_emergency_contact_phone := '+' || v_emergency_contact_phone;
    END IF;

    IF v_emergency_contact_phone IS NULL
       OR v_emergency_contact_phone !~ '^\+[1-9]\d{7,14}$'
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Emergency contact phone must be in valid E.164 format.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.riders
  SET
    vehicle_number = COALESCE(v_vehicle_number, vehicle_number),
    vehicle_type = COALESCE(v_vehicle_type, vehicle_type),
    vehicle_model = CASE WHEN p_vehicle_model IS NOT NULL THEN v_vehicle_model ELSE vehicle_model END,
    driving_license_number = COALESCE(v_driving_license_number, driving_license_number),
    emergency_contact_phone = COALESCE(v_emergency_contact_phone, emergency_contact_phone)
  WHERE id = v_rider.id
  RETURNING * INTO v_updated;

  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_rider_profile(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_rider_profile(text, text, text, text, text) TO authenticated, service_role;
