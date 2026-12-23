-- ============================================================================
-- Phase 13, Migration 2 (Task 13.2): Driver Application Binding,
-- Granular Review, Resubmission History & Material Change Re-Review
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend `public.rider_applications` for Structured V2 Applications
-- ----------------------------------------------------------------------------
ALTER TABLE public.rider_applications
  ADD COLUMN IF NOT EXISTS rider_id uuid REFERENCES public.riders (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS city_id uuid REFERENCES public.service_cities (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS ambulance_id uuid REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS portrait_asset_id uuid REFERENCES public.driver_portraits (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS ambulance_photo_id uuid REFERENCES public.ambulance_photos (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS rate_paise_per_km integer CHECK (rate_paise_per_km IS NULL OR rate_paise_per_km > 0),
  ADD COLUMN IF NOT EXISTS facility_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  ADD COLUMN IF NOT EXISTS document_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone text,
  ADD COLUMN IF NOT EXISTS vehicle_model text,
  ADD COLUMN IF NOT EXISTS ambulance_category public.ambulance_category,
  ADD COLUMN IF NOT EXISTS is_v2 boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS previous_application_id uuid REFERENCES public.rider_applications (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_summary jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_rider_applications_rider_created
  ON public.rider_applications (rider_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rider_applications_v2_status_created
  ON public.rider_applications (is_v2, status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Immutable Review History Table (`public.driver_application_reviews`)
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_application_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.rider_applications (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  review_round integer NOT NULL CHECK (review_round >= 1),
  decision public.rider_approval_status NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reviewer_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  overall_reason text,
  item_decisions jsonb NOT NULL DEFAULT '{}'::jsonb,
  audit_log_id uuid REFERENCES public.audit_logs (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_driver_application_reviews_rider_round
  ON public.driver_application_reviews (rider_id, review_round DESC);

CREATE INDEX idx_driver_application_reviews_app
  ON public.driver_application_reviews (application_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_driver_application_reviews_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION '[FORBIDDEN] driver_application_reviews is immutable and cannot be updated.'
      USING ERRCODE = '42501';
  END IF;

  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );

  IF current_user = 'service_role'
     OR v_jwt_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role IS NULL)
  THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION '[FORBIDDEN] driver_application_reviews cannot be deleted.'
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_driver_application_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.driver_application_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_driver_application_reviews_immutable();

ALTER TABLE public.driver_application_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_application_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_application_reviews TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_application_reviews TO service_role;

CREATE POLICY driver_application_reviews_select_own_or_admin
  ON public.driver_application_reviews
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 3. Update `register_ambulance` so Primary Vehicle Edits Pause Requests
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_ambulance(
  p_registration_number text,
  p_model text,
  p_category public.ambulance_category,
  p_facility_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_is_primary boolean DEFAULT NULL,
  p_ambulance_id uuid DEFAULT NULL,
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
  v_reg_number text;
  v_model text;
  v_raw_facilities uuid[];
  v_facility_ids uuid[];
  v_valid_fac_count integer := 0;
  v_request_hash text;
  v_idem_row record;
  v_existing_owner_id uuid;
  v_existing_ambulance public.ambulances%ROWTYPE;
  v_has_active_primary boolean := false;
  v_resolved_is_primary boolean;
  v_ambulance public.ambulances%ROWTYPE;
  v_facilities jsonb := '[]'::jsonb;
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

  v_reg_number := upper(regexp_replace(trim(COALESCE(p_registration_number, '')), '[\s\-_]+', '', 'g'));
  IF v_reg_number !~ '^[A-Z0-9]{4,20}$' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Vehicle registration number must contain 4 to 20 alphanumeric characters.'
      USING ERRCODE = 'P0001';
  END IF;

  v_model := trim(COALESCE(p_model, ''));
  IF char_length(v_model) < 2 OR char_length(v_model) > 120 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance model must be between 2 and 120 characters.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_category IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance category (basic, medium, or advanced) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_raw_facilities := COALESCE(p_facility_ids, ARRAY[]::uuid[]);
  IF EXISTS (SELECT 1 FROM unnest(v_raw_facilities) AS f WHERE f IS NULL) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Facility IDs cannot contain null values.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(array_agg(t.f ORDER BY t.min_ord), ARRAY[]::uuid[])
  INTO v_facility_ids
  FROM (
    SELECT f, min(ord) AS min_ord
    FROM unnest(v_raw_facilities) WITH ORDINALITY AS u(f, ord)
    GROUP BY f
  ) AS t;

  IF COALESCE(array_length(v_facility_ids, 1), 0) > 50 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Cannot assign more than 50 facilities to one ambulance.'
      USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(array_length(v_facility_ids, 1), 0) > 0 THEN
    SELECT count(*)::integer
    INTO v_valid_fac_count
    FROM public.ambulance_facilities af
    WHERE af.id = ANY (v_facility_ids)
      AND af.is_active = true;

    IF v_valid_fac_count <> array_length(v_facility_ids, 1) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] One or more selected facilities do not exist or are inactive.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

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
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot register or modify ambulances.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'registration_number', v_reg_number,
            'model', v_model,
            'category', p_category,
            'facility_ids', v_facility_ids,
            'is_primary', p_is_primary,
            'ambulance_id', p_ambulance_id
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'register_ambulance'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < now();

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'register_ambulance'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different ambulance payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF p_ambulance_id IS NULL THEN
    SELECT a.rider_id
    INTO v_existing_owner_id
    FROM public.ambulances a
    WHERE a.registration_number = v_reg_number
    LIMIT 1;

    IF FOUND THEN
      IF v_existing_owner_id <> v_rider.id THEN
        RAISE EXCEPTION '[CONFLICT] Vehicle registration number is already registered to another driver and requires admin review.'
          USING ERRCODE = 'P0001';
      ELSE
        RAISE EXCEPTION '[CONFLICT] This vehicle registration number is already registered on your profile.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.ambulances a
      WHERE a.rider_id = v_rider.id
        AND a.is_primary = true
        AND a.review_status IN ('pending', 'approved')
    )
    INTO v_has_active_primary;

    IF p_is_primary = true AND v_has_active_primary THEN
      RAISE EXCEPTION '[CONFLICT] Driver already has an active or pending primary ambulance.'
        USING ERRCODE = 'P0001';
    END IF;

    v_resolved_is_primary := COALESCE(p_is_primary, NOT v_has_active_primary);

    INSERT INTO public.ambulances (
      rider_id,
      registration_number,
      model,
      category,
      review_status,
      is_primary
    )
    VALUES (
      v_rider.id,
      v_reg_number,
      v_model,
      p_category,
      'pending',
      v_resolved_is_primary
    )
    RETURNING * INTO v_ambulance;
  ELSE
    SELECT *
    INTO v_existing_ambulance
    FROM public.ambulances a
    WHERE a.id = p_ambulance_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Ambulance not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF v_existing_ambulance.rider_id <> v_rider.id THEN
      RAISE EXCEPTION '[FORBIDDEN] You cannot modify or transfer another driver''s ambulance.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT a.rider_id
    INTO v_existing_owner_id
    FROM public.ambulances a
    WHERE a.registration_number = v_reg_number
      AND a.id <> p_ambulance_id
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION '[CONFLICT] Vehicle registration number conflicts with an existing registration and requires admin review.'
        USING ERRCODE = 'P0001';
    END IF;

    IF p_is_primary = true AND EXISTS (
      SELECT 1
      FROM public.ambulances a
      WHERE a.rider_id = v_rider.id
        AND a.id <> p_ambulance_id
        AND a.is_primary = true
        AND a.review_status IN ('pending', 'approved')
    ) THEN
      RAISE EXCEPTION '[CONFLICT] Driver already has an active or pending primary ambulance.'
        USING ERRCODE = 'P0001';
    END IF;

    v_resolved_is_primary := COALESCE(p_is_primary, v_existing_ambulance.is_primary);

    UPDATE public.ambulances
    SET
      registration_number = v_reg_number,
      model = v_model,
      category = p_category,
      is_primary = v_resolved_is_primary,
      review_status = 'pending',
      reviewed_by = NULL,
      reviewed_at = NULL,
      rejection_reason = NULL
    WHERE id = p_ambulance_id
    RETURNING * INTO v_ambulance;

    DELETE FROM public.ambulance_facility_assignments
    WHERE ambulance_id = p_ambulance_id;

    -- Material vehicle change pauses new V2 invitations until renewed review completes.
    IF (v_existing_ambulance.is_primary = true OR v_resolved_is_primary = true)
       AND v_rider.requests_enabled = true
    THEN
      PERFORM set_config('app.bypass_column_guard', 'on', true);
      UPDATE public.riders
      SET requests_enabled = false
      WHERE id = v_rider.id;
    END IF;
  END IF;

  IF COALESCE(array_length(v_facility_ids, 1), 0) > 0 THEN
    INSERT INTO public.ambulance_facility_assignments (
      ambulance_id,
      facility_id,
      verification_status
    )
    SELECT
      v_ambulance.id,
      fid,
      'pending'
    FROM unnest(v_facility_ids) AS fid;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'assignment_id', afa.id,
        'facility_id', af.id,
        'code', af.code,
        'label', af.label,
        'verification_status', afa.verification_status
      )
      ORDER BY af.label ASC, af.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_facilities
  FROM public.ambulance_facility_assignments afa
  JOIN public.ambulance_facilities af ON af.id = afa.facility_id
  WHERE afa.ambulance_id = v_ambulance.id;

  v_result := jsonb_build_object(
    'ambulance', to_jsonb(v_ambulance),
    'facilities', v_facilities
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
      'register_ambulance',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.register_ambulance(text, text, public.ambulance_category, uuid[], boolean, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_ambulance(text, text, public.ambulance_category, uuid[], boolean, uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.update_driver_service_city(...)
--    Material service-city change resets affected city membership to pending
--    and disables new requests until reviewed, preserving history.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_driver_service_city(
  p_city_id uuid,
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
  v_city public.service_cities%ROWTYPE;
  v_membership public.driver_service_locations%ROWTYPE;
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
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_city_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Service city ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_city
  FROM public.service_cities
  WHERE id = p_city_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Selected service city does not exist or is inactive.'
      USING ERRCODE = 'P0001';
  END IF;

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
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot update their service city.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object('city_id', p_city_id)::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'update_driver_service_city'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < now();

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'update_driver_service_city'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different city payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  -- Deactivate prior other city memberships while retaining audit/history rows.
  UPDATE public.driver_service_locations
  SET is_active = false
  WHERE rider_id = v_rider.id
    AND city_id <> p_city_id
    AND is_active = true;

  INSERT INTO public.driver_service_locations (
    rider_id,
    city_id,
    approval_status,
    is_active
  )
  VALUES (
    v_rider.id,
    p_city_id,
    'pending',
    true
  )
  ON CONFLICT (rider_id, city_id) DO UPDATE SET
    is_active = true,
    approval_status = 'pending',
    reviewed_by = NULL,
    reviewed_at = NULL,
    rejection_reason = NULL
  RETURNING * INTO v_membership;

  IF v_rider.requests_enabled = true THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);
    UPDATE public.riders
    SET requests_enabled = false
    WHERE id = v_rider.id;
  END IF;

  v_result := jsonb_build_object(
    'membership', to_jsonb(v_membership),
    'service_city', jsonb_build_object(
      'id', v_city.id,
      'code', v_city.code,
      'label', v_city.label
    ),
    'requests_enabled', false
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
      'update_driver_service_city',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.update_driver_service_city(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_driver_service_city(uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.submit_driver_application(...)
--    Validates profile, active city, owned ambulance & facilities, all 5 KYC
--    documents, separate display portrait & vehicle photo, and positive rate.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_driver_application(
  p_profile jsonb,
  p_city_id uuid,
  p_ambulance_id uuid,
  p_document_ids jsonb,
  p_portrait_asset_id uuid,
  p_ambulance_photo_id uuid,
  p_rate_paise_per_km integer,
  p_facility_ids uuid[] DEFAULT NULL,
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
  v_updated_rider public.riders%ROWTYPE;
  v_city public.service_cities%ROWTYPE;
  v_ambulance public.ambulances%ROWTYPE;
  v_portrait public.driver_portraits%ROWTYPE;
  v_amb_photo public.ambulance_photos%ROWTYPE;
  v_membership public.driver_service_locations%ROWTYPE;
  v_application public.rider_applications%ROWTYPE;
  v_prev_app_id uuid;

  v_full_name text;
  v_phone text;
  v_email text;
  v_emergency_phone text;
  v_dl_number text;
  v_exp_years smallint;
  v_exp_raw text;
  v_notes text;

  v_req_doc_types text[] := ARRAY[
    'driving_license',
    'aadhaar_or_id',
    'vehicle_rc',
    'vehicle_insurance',
    'ambulance_permit'
  ];
  v_unknown_doc_keys text[];
  v_doc_type text;
  v_doc_id_raw text;
  v_doc_id uuid;
  v_doc_row public.rider_documents%ROWTYPE;

  v_raw_facilities uuid[];
  v_facility_ids uuid[];
  v_existing_facility_ids uuid[];
  v_valid_fac_count integer := 0;
  v_facilities jsonb := '[]'::jsonb;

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
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Validate profile object
  IF p_profile IS NULL OR jsonb_typeof(p_profile) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Driver profile object is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_full_name := NULLIF(trim(COALESCE(p_profile ->> 'full_name', '')), '');
  IF v_full_name IS NULL OR char_length(v_full_name) < 2 OR char_length(v_full_name) > 120 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Driver full_name must be between 2 and 120 characters.'
      USING ERRCODE = 'P0001';
  END IF;

  v_phone := NULLIF(regexp_replace(trim(COALESCE(p_profile ->> 'phone', '')), '[\s\-()]', '', 'g'), '');
  IF v_phone ~ '^[6-9]\d{9}$' THEN
    v_phone := '+91' || v_phone;
  ELSIF v_phone ~ '^0[6-9]\d{9}$' THEN
    v_phone := '+91' || substr(v_phone, 2);
  ELSIF v_phone ~ '^91[6-9]\d{9}$' THEN
    v_phone := '+' || v_phone;
  END IF;

  IF v_phone IS NULL OR v_phone !~ '^\+[1-9]\d{7,14}$' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid E.164 phone number is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_email := NULLIF(lower(trim(COALESCE(p_profile ->> 'email', ''))), '');
  IF v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Email address format is invalid.'
      USING ERRCODE = 'P0001';
  END IF;

  v_emergency_phone := NULLIF(regexp_replace(trim(COALESCE(p_profile ->> 'emergency_contact_phone', '')), '[\s\-()]', '', 'g'), '');
  IF v_emergency_phone IS NOT NULL THEN
    IF v_emergency_phone ~ '^[6-9]\d{9}$' THEN
      v_emergency_phone := '+91' || v_emergency_phone;
    ELSIF v_emergency_phone ~ '^0[6-9]\d{9}$' THEN
      v_emergency_phone := '+91' || substr(v_emergency_phone, 2);
    ELSIF v_emergency_phone ~ '^91[6-9]\d{9}$' THEN
      v_emergency_phone := '+' || v_emergency_phone;
    END IF;
    IF v_emergency_phone !~ '^\+[1-9]\d{7,14}$' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Emergency contact phone must be in valid E.164 format.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_dl_number := NULLIF(upper(trim(COALESCE(p_profile ->> 'driving_license_number', ''))), '');
  v_notes := NULLIF(trim(COALESCE(p_profile ->> 'notes', '')), '');
  IF v_notes IS NOT NULL AND char_length(v_notes) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Notes must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  v_exp_raw := NULLIF(trim(COALESCE(p_profile ->> 'experience_years', '')), '');
  IF v_exp_raw IS NOT NULL THEN
    IF v_exp_raw !~ '^\d+$' OR v_exp_raw::integer < 0 OR v_exp_raw::integer > 60 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Experience years must be an integer between 0 and 60.'
        USING ERRCODE = 'P0001';
    END IF;
    v_exp_years := v_exp_raw::smallint;
  END IF;

  -- Validate positive rate
  IF p_rate_paise_per_km IS NULL
     OR p_rate_paise_per_km <= 0
     OR p_rate_paise_per_km > 10000000
  THEN
    RAISE EXCEPTION '[INVALID_RATE] Driver rate must be a positive integer between 1 and 10000000 paise per kilometre.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Validate active service city
  IF p_city_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Service city ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_city
  FROM public.service_cities
  WHERE id = p_city_id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Selected service city does not exist or is inactive.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency check (after cheap parameter sanity, before mutations)
  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'profile', p_profile,
            'city_id', p_city_id,
            'ambulance_id', p_ambulance_id,
            'document_ids', p_document_ids,
            'portrait_asset_id', p_portrait_asset_id,
            'ambulance_photo_id', p_ambulance_photo_id,
            'rate_paise_per_km', p_rate_paise_per_km,
            'facility_ids', p_facility_ids
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'submit_driver_application'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < now();

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'submit_driver_application'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different driver application payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  -- Ensure owned pending rider identity and lock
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
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot submit applications.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.rider_applications ra
    WHERE ra.user_id = v_user_id
      AND ra.status = 'pending'
  ) THEN
    RAISE EXCEPTION '[CONFLICT] A pending driver application already exists.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Validate owned ambulance
  IF p_ambulance_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_ambulance
  FROM public.ambulances
  WHERE id = p_ambulance_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ambulance not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_ambulance.rider_id <> v_rider.id THEN
    RAISE EXCEPTION '[FORBIDDEN] You cannot submit an application using another driver''s ambulance.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Sync optional facility_ids if passed; reset ambulance review if set changed
  IF p_facility_ids IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM unnest(p_facility_ids) AS f WHERE f IS NULL) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Facility IDs cannot contain null values.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(array_agg(t.f ORDER BY t.min_ord), ARRAY[]::uuid[])
    INTO v_facility_ids
    FROM (
      SELECT f, min(ord) AS min_ord
      FROM unnest(p_facility_ids) WITH ORDINALITY AS u(f, ord)
      GROUP BY f
    ) AS t;

    IF COALESCE(array_length(v_facility_ids, 1), 0) > 50 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Cannot assign more than 50 facilities to one ambulance.'
        USING ERRCODE = 'P0001';
    END IF;

    IF COALESCE(array_length(v_facility_ids, 1), 0) > 0 THEN
      SELECT count(*)::integer
      INTO v_valid_fac_count
      FROM public.ambulance_facilities af
      WHERE af.id = ANY (v_facility_ids)
        AND af.is_active = true;

      IF v_valid_fac_count <> array_length(v_facility_ids, 1) THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] One or more selected facilities do not exist or are inactive.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    SELECT COALESCE(array_agg(afa.facility_id ORDER BY afa.facility_id), ARRAY[]::uuid[])
    INTO v_existing_facility_ids
    FROM public.ambulance_facility_assignments afa
    WHERE afa.ambulance_id = v_ambulance.id;

    DELETE FROM public.ambulance_facility_assignments afa
    WHERE afa.ambulance_id = v_ambulance.id
      AND NOT (afa.facility_id = ANY (v_facility_ids));

    INSERT INTO public.ambulance_facility_assignments (
      ambulance_id,
      facility_id,
      verification_status
    )
    SELECT
      v_ambulance.id,
      fid,
      'pending'
    FROM unnest(v_facility_ids) AS fid
    ON CONFLICT (ambulance_id, facility_id) DO NOTHING;

    IF (
      SELECT COALESCE(array_agg(x ORDER BY x), ARRAY[]::uuid[])
      FROM unnest(v_facility_ids) AS x
    ) IS DISTINCT FROM v_existing_facility_ids THEN
      UPDATE public.ambulances
      SET
        review_status = 'pending',
        reviewed_by = NULL,
        reviewed_at = NULL,
        rejection_reason = NULL
      WHERE id = v_ambulance.id
      RETURNING * INTO v_ambulance;
    END IF;
  ELSE
    SELECT COALESCE(array_agg(afa.facility_id ORDER BY afa.facility_id), ARRAY[]::uuid[])
    INTO v_facility_ids
    FROM public.ambulance_facility_assignments afa
    WHERE afa.ambulance_id = v_ambulance.id;
  END IF;

  -- Validate all 5 required KYC documents
  IF p_document_ids IS NULL OR jsonb_typeof(p_document_ids) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] document_ids must be an object mapping all 5 required KYC document types.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg(k ORDER BY k)
  INTO v_unknown_doc_keys
  FROM jsonb_object_keys(p_document_ids) AS k
  WHERE NOT (k = ANY (v_req_doc_types));

  IF v_unknown_doc_keys IS NOT NULL AND array_length(v_unknown_doc_keys, 1) > 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Unsupported KYC document key(s) in document_ids: %', array_to_string(v_unknown_doc_keys, ', ')
      USING ERRCODE = 'P0001';
  END IF;

  FOREACH v_doc_type IN ARRAY v_req_doc_types LOOP
    v_doc_id_raw := NULLIF(trim(COALESCE(p_document_ids ->> v_doc_type, '')), '');
    IF v_doc_id_raw IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Missing required KYC document: %.', v_doc_type
        USING ERRCODE = 'P0001';
    END IF;

    BEGIN
      v_doc_id := v_doc_id_raw::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Invalid document UUID for %.', v_doc_type
        USING ERRCODE = 'P0001';
    END;

    SELECT *
    INTO v_doc_row
    FROM public.rider_documents
    WHERE id = v_doc_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] KYC document for % not found.', v_doc_type
        USING ERRCODE = 'P0001';
    END IF;

    IF v_doc_row.rider_id <> v_rider.id THEN
      RAISE EXCEPTION '[FORBIDDEN] KYC document for % belongs to another driver.', v_doc_type
        USING ERRCODE = 'P0001';
    END IF;

    IF v_doc_row.document_type::text <> v_doc_type THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Document supplied for % has mismatched type (%).', v_doc_type, v_doc_row.document_type
        USING ERRCODE = 'P0001';
    END IF;

    IF v_doc_row.verification_status = 'rejected' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rejected KYC document (%) must be re-uploaded before resubmitting.', v_doc_type
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  -- Validate separate display portrait asset (never accepts rider_documents)
  IF p_portrait_asset_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Display portrait asset ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_portrait
  FROM public.driver_portraits
  WHERE id = p_portrait_asset_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid driver display portrait is required (private KYC files cannot be used as display portraits).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_portrait.rider_id <> v_rider.id THEN
    RAISE EXCEPTION '[FORBIDDEN] Display portrait belongs to another driver.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_portrait.is_current <> true THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Display portrait has been superseded; select the current uploaded portrait.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_portrait.review_status = 'rejected' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rejected display portrait must be replaced before resubmitting.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Validate separate display ambulance photo asset (never accepts rider_documents)
  IF p_ambulance_photo_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance display photo asset ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_amb_photo
  FROM public.ambulance_photos
  WHERE id = p_ambulance_photo_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid ambulance display photo is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb_photo.rider_id <> v_rider.id THEN
    RAISE EXCEPTION '[FORBIDDEN] Ambulance photo belongs to another driver.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb_photo.ambulance_id <> v_ambulance.id THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance photo does not belong to the selected ambulance.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb_photo.is_current <> true THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance photo has been superseded; select the current uploaded vehicle photo.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb_photo.review_status = 'rejected' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rejected ambulance photo must be replaced before resubmitting.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Upsert active city membership (keep approved if unchanged & already approved, otherwise pending)
  UPDATE public.driver_service_locations
  SET is_active = false
  WHERE rider_id = v_rider.id
    AND city_id <> p_city_id
    AND is_active = true;

  INSERT INTO public.driver_service_locations (
    rider_id,
    city_id,
    approval_status,
    is_active
  )
  VALUES (
    v_rider.id,
    p_city_id,
    'pending',
    true
  )
  ON CONFLICT (rider_id, city_id) DO UPDATE SET
    is_active = true,
    approval_status = CASE
      WHEN public.driver_service_locations.approval_status = 'rejected' THEN 'pending'
      ELSE public.driver_service_locations.approval_status
    END,
    rejection_reason = CASE
      WHEN public.driver_service_locations.approval_status = 'rejected' THEN NULL
      ELSE public.driver_service_locations.rejection_reason
    END
  RETURNING * INTO v_membership;

  -- Link previous V2 application if resubmitting
  SELECT ra.id
  INTO v_prev_app_id
  FROM public.rider_applications ra
  WHERE ra.user_id = v_user_id
    AND ra.is_v2 = true
  ORDER BY ra.created_at DESC, ra.id DESC
  LIMIT 1;

  INSERT INTO public.rider_applications (
    user_id,
    rider_id,
    full_name,
    phone,
    email,
    city_area,
    city_id,
    vehicle_number,
    vehicle_type,
    vehicle_model,
    ambulance_id,
    ambulance_category,
    portrait_asset_id,
    ambulance_photo_id,
    rate_paise_per_km,
    facility_ids,
    document_ids,
    driving_license_number,
    emergency_contact_phone,
    experience_years,
    notes,
    status,
    source,
    is_v2,
    previous_application_id
  )
  VALUES (
    v_user_id,
    v_rider.id,
    v_full_name,
    v_phone,
    v_email,
    v_city.label,
    v_city.id,
    v_ambulance.registration_number,
    'v2_' || v_ambulance.category::text,
    v_ambulance.model,
    v_ambulance.id,
    v_ambulance.category,
    v_portrait.id,
    v_amb_photo.id,
    p_rate_paise_per_km,
    v_facility_ids,
    p_document_ids,
    COALESCE(v_dl_number, COALESCE(v_rider.driving_license_number, '')),
    v_emergency_phone,
    v_exp_years,
    v_notes,
    'pending',
    'mobile_app',
    true,
    v_prev_app_id
  )
  RETURNING * INTO v_application;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    application_id = v_application.id,
    rate_paise_per_km = p_rate_paise_per_km,
    vehicle_number = v_ambulance.registration_number,
    vehicle_model = v_ambulance.model,
    driving_license_number = COALESCE(v_dl_number, driving_license_number),
    emergency_contact_phone = COALESCE(v_emergency_phone, emergency_contact_phone),
    approval_status = CASE
      WHEN approval_status = 'rejected' THEN 'pending'
      ELSE approval_status
    END,
    requests_enabled = false,
    is_online = false
  WHERE id = v_rider.id
  RETURNING * INTO v_updated_rider;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'assignment_id', afa.id,
        'facility_id', af.id,
        'code', af.code,
        'label', af.label,
        'verification_status', afa.verification_status
      )
      ORDER BY af.label ASC, af.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_facilities
  FROM public.ambulance_facility_assignments afa
  JOIN public.ambulance_facilities af ON af.id = afa.facility_id
  WHERE afa.ambulance_id = v_ambulance.id;

  v_result := jsonb_build_object(
    'application', to_jsonb(v_application),
    'rider', to_jsonb(v_updated_rider),
    'ambulance', to_jsonb(v_ambulance),
    'service_city', jsonb_build_object(
      'id', v_city.id,
      'code', v_city.code,
      'label', v_city.label,
      'membership_status', v_membership.approval_status
    ),
    'facilities', v_facilities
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
      'submit_driver_application',
      p_idempotency_key::text,
      v_request_hash,
      201,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_driver_application(jsonb, uuid, uuid, jsonb, uuid, uuid, integer, uuid[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_driver_application(jsonb, uuid, uuid, jsonb, uuid, uuid, integer, uuid[], uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.admin_review_driver(p_application_id, p_decisions, p_reason)
--    Admin-only granular review enforcing self-approval block, complete
--    verification before approval, specific rejection reasons, audit logging,
--    and immutable review history preservation.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_driver(
  p_application_id uuid,
  p_decisions jsonb,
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

  v_app public.rider_applications%ROWTYPE;
  v_updated_app public.rider_applications%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_updated_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_ambulance public.ambulances%ROWTYPE;
  v_portrait public.driver_portraits%ROWTYPE;
  v_amb_photo public.ambulance_photos%ROWTYPE;
  v_city public.service_cities%ROWTYPE;
  v_membership public.driver_service_locations%ROWTYPE;

  v_app_decision_raw text;
  v_app_decision public.rider_approval_status;

  v_req_doc_types text[] := ARRAY[
    'driving_license',
    'aadhaar_or_id',
    'vehicle_rc',
    'vehicle_insurance',
    'ambulance_permit'
  ];
  v_doc_type text;
  v_item jsonb;
  v_item_status text;
  v_item_reason text;
  v_doc_id uuid;
  v_doc_row public.rider_documents%ROWTYPE;

  v_fac_key text;
  v_fac_id uuid;
  v_fac_assign public.ambulance_facility_assignments%ROWTYPE;

  v_missing_items text[] := ARRAY[]::text[];
  v_rej_reasons text[] := ARRAY[]::text[];
  v_final_rejection_reason text;
  v_unverified_fac_count integer := 0;

  v_review_round integer;
  v_audit_id uuid;
  v_review public.driver_application_reviews%ROWTYPE;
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

  IF p_application_id IS NULL
     OR p_decisions IS NULL
     OR jsonb_typeof(p_decisions) <> 'object'
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Application ID and a valid decisions object are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_app_decision_raw := lower(trim(COALESCE(p_decisions ->> 'application_decision', '')));
  IF v_app_decision_raw NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] decisions.application_decision must be ''approved'' or ''rejected''.'
      USING ERRCODE = 'P0001';
  END IF;
  v_app_decision := v_app_decision_raw::public.rider_approval_status;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');

  -- Lock application
  SELECT *
  INTO v_app
  FROM public.rider_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver application not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app.is_v2 <> true OR v_app.rider_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Target application is not a V2 structured driver application.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Driver application has already been reviewed (%).', v_app.status
      USING ERRCODE = 'P0001';
  END IF;

  -- Block self-approval / self-review
  IF v_actor_id IS NOT NULL AND v_actor_id = v_app.user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Administrators cannot review or approve their own driver application.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock rider, profile, ambulance
  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_app.rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked rider record not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_rider.user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Linked user profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_app_decision = 'approved' AND v_profile.account_status <> 'active' THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Cannot approve a driver whose account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Apply KYC document decisions if provided
  IF p_decisions ? 'documents' THEN
    IF jsonb_typeof(p_decisions -> 'documents') <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.documents must be an object.'
        USING ERRCODE = 'P0001';
    END IF;

    FOR v_doc_type IN SELECT jsonb_object_keys(p_decisions -> 'documents') LOOP
      IF NOT (v_doc_type = ANY (v_req_doc_types)) THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Unknown KYC document type in decisions.documents: %.', v_doc_type
          USING ERRCODE = 'P0001';
      END IF;

      v_item := (p_decisions -> 'documents') -> v_doc_type;
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Decision for document % must be an object.', v_doc_type
          USING ERRCODE = 'P0001';
      END IF;

      v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
      IF v_item_status NOT IN ('verified', 'rejected') THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Document % status must be ''verified'' or ''rejected''.', v_doc_type
          USING ERRCODE = 'P0001';
      END IF;

      v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
      IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for document %.', v_doc_type
          USING ERRCODE = 'P0001';
      END IF;

      v_doc_id := (v_app.document_ids ->> v_doc_type)::uuid;
      SELECT *
      INTO v_doc_row
      FROM public.rider_documents
      WHERE id = v_doc_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION '[NOT_FOUND] Bound KYC document for % not found.', v_doc_type
          USING ERRCODE = 'P0001';
      END IF;

      UPDATE public.rider_documents
      SET
        verification_status = v_item_status::public.document_verification_status,
        verified_by = v_actor_id,
        verified_at = now(),
        rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
      WHERE id = v_doc_row.id;

      IF v_item_status = 'rejected' THEN
        v_rej_reasons := array_append(v_rej_reasons, v_doc_type || ': ' || v_item_reason);
      END IF;
    END LOOP;
  END IF;

  -- Apply portrait decision if provided
  IF p_decisions ? 'portrait' THEN
    v_item := p_decisions -> 'portrait';
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.portrait must be an object.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
    IF v_item_status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Portrait decision status must be ''approved'' or ''rejected''.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
    IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for portrait.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.driver_portraits
    SET
      review_status = v_item_status::public.rider_approval_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
    WHERE id = v_app.portrait_asset_id;

    IF v_item_status = 'rejected' THEN
      PERFORM set_config('app.bypass_column_guard', 'on', true);
      UPDATE public.riders
      SET approved_portrait_id = NULL
      WHERE id = v_rider.id;
      v_rej_reasons := array_append(v_rej_reasons, 'portrait: ' || v_item_reason);
    END IF;
  END IF;

  -- Apply ambulance_photo decision if provided
  IF p_decisions ? 'ambulance_photo' THEN
    v_item := p_decisions -> 'ambulance_photo';
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.ambulance_photo must be an object.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
    IF v_item_status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance photo decision status must be ''approved'' or ''rejected''.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
    IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for ambulance_photo.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.ambulance_photos
    SET
      review_status = v_item_status::public.rider_approval_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
    WHERE id = v_app.ambulance_photo_id;

    IF v_item_status = 'rejected' THEN
      v_rej_reasons := array_append(v_rej_reasons, 'ambulance_photo: ' || v_item_reason);
    END IF;
  END IF;

  -- Apply ambulance decision if provided
  IF p_decisions ? 'ambulance' THEN
    v_item := p_decisions -> 'ambulance';
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.ambulance must be an object.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
    IF v_item_status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance decision status must be ''approved'' or ''rejected''.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
    IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for ambulance.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.ambulances
    SET
      review_status = v_item_status::public.rider_approval_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
    WHERE id = v_app.ambulance_id;

    IF v_item_status = 'rejected' THEN
      v_rej_reasons := array_append(v_rej_reasons, 'ambulance: ' || v_item_reason);
    END IF;
  END IF;

  -- Apply facility assignment decisions if provided
  IF p_decisions ? 'facilities' THEN
    IF jsonb_typeof(p_decisions -> 'facilities') <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.facilities must be an object keyed by facility UUID.'
        USING ERRCODE = 'P0001';
    END IF;

    FOR v_fac_key IN SELECT jsonb_object_keys(p_decisions -> 'facilities') LOOP
      BEGIN
        v_fac_id := v_fac_key::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Invalid facility UUID in decisions.facilities: %.', v_fac_key
          USING ERRCODE = 'P0001';
      END;

      v_item := (p_decisions -> 'facilities') -> v_fac_key;
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Decision for facility % must be an object.', v_fac_key
          USING ERRCODE = 'P0001';
      END IF;

      v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
      IF v_item_status NOT IN ('verified', 'rejected') THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Facility % status must be ''verified'' or ''rejected''.', v_fac_key
          USING ERRCODE = 'P0001';
      END IF;

      v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
      IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for facility %.', v_fac_key
          USING ERRCODE = 'P0001';
      END IF;

      SELECT *
      INTO v_fac_assign
      FROM public.ambulance_facility_assignments
      WHERE ambulance_id = v_app.ambulance_id
        AND facility_id = v_fac_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Facility % is not assigned to the application ambulance.', v_fac_key
          USING ERRCODE = 'P0001';
      END IF;

      UPDATE public.ambulance_facility_assignments
      SET
        verification_status = v_item_status::public.document_verification_status,
        verified_by = v_actor_id,
        verified_at = now(),
        rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
      WHERE id = v_fac_assign.id;

      IF v_item_status = 'rejected' THEN
        v_rej_reasons := array_append(v_rej_reasons, 'facility(' || v_fac_key || '): ' || v_item_reason);
      END IF;
    END LOOP;
  END IF;

  -- Apply service_city decision if provided
  IF p_decisions ? 'service_city' THEN
    v_item := p_decisions -> 'service_city';
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] decisions.service_city must be an object.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_status := lower(trim(COALESCE(v_item ->> 'status', '')));
    IF v_item_status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city decision status must be ''approved'' or ''rejected''.'
        USING ERRCODE = 'P0001';
    END IF;

    v_item_reason := NULLIF(trim(COALESCE(v_item ->> 'reason', '')), '');
    IF v_item_status = 'rejected' AND (v_item_reason IS NULL OR char_length(v_item_reason) < 3) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason (min 3 characters) is required for service_city.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.driver_service_locations
    SET
      approval_status = v_item_status::public.rider_approval_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN v_item_status = 'rejected' THEN v_item_reason ELSE NULL END
    WHERE rider_id = v_rider.id
      AND city_id = v_app.city_id;

    IF v_item_status = 'rejected' THEN
      v_rej_reasons := array_append(v_rej_reasons, 'service_city: ' || v_item_reason);
    END IF;
  END IF;

  -- Enforce completeness before approving
  IF v_app_decision = 'approved' THEN
    FOREACH v_doc_type IN ARRAY v_req_doc_types LOOP
      v_doc_id := (v_app.document_ids ->> v_doc_type)::uuid;
      SELECT * INTO v_doc_row FROM public.rider_documents WHERE id = v_doc_id;
      IF NOT FOUND OR v_doc_row.verification_status <> 'verified' THEN
        v_missing_items := array_append(v_missing_items, 'document:' || v_doc_type);
      END IF;
    END LOOP;

    SELECT * INTO v_portrait FROM public.driver_portraits WHERE id = v_app.portrait_asset_id;
    IF NOT FOUND OR v_portrait.is_current <> true OR v_portrait.review_status <> 'approved' THEN
      v_missing_items := array_append(v_missing_items, 'portrait');
    END IF;

    SELECT * INTO v_amb_photo FROM public.ambulance_photos WHERE id = v_app.ambulance_photo_id;
    IF NOT FOUND OR v_amb_photo.is_current <> true OR v_amb_photo.review_status <> 'approved' THEN
      v_missing_items := array_append(v_missing_items, 'ambulance_photo');
    END IF;

    SELECT * INTO v_ambulance FROM public.ambulances WHERE id = v_app.ambulance_id;
    IF NOT FOUND OR v_ambulance.review_status <> 'approved' OR v_ambulance.is_primary <> true THEN
      v_missing_items := array_append(v_missing_items, 'ambulance');
    END IF;

    SELECT count(*)::integer
    INTO v_unverified_fac_count
    FROM public.ambulance_facility_assignments afa
    WHERE afa.ambulance_id = v_app.ambulance_id
      AND afa.verification_status <> 'verified';

    IF v_unverified_fac_count > 0 THEN
      v_missing_items := array_append(v_missing_items, 'facilities');
    END IF;

    SELECT *
    INTO v_membership
    FROM public.driver_service_locations
    WHERE rider_id = v_rider.id
      AND city_id = v_app.city_id;

    SELECT *
    INTO v_city
    FROM public.service_cities
    WHERE id = v_app.city_id;

    IF NOT FOUND OR v_city.is_active <> true OR v_membership.id IS NULL OR v_membership.approval_status <> 'approved' OR v_membership.is_active <> true THEN
      v_missing_items := array_append(v_missing_items, 'service_city');
    END IF;

    IF v_app.rate_paise_per_km IS NULL OR v_app.rate_paise_per_km <= 0 THEN
      v_missing_items := array_append(v_missing_items, 'rate_paise_per_km');
    END IF;

    IF array_length(v_missing_items, 1) > 0 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Incomplete review: cannot approve driver application until all required items are verified/approved (%).', array_to_string(v_missing_items, ', ')
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    -- Rejection requires an overall reason or at least one item-level rejection reason
    IF (v_clean_reason IS NULL OR char_length(v_clean_reason) < 3)
       AND COALESCE(array_length(v_rej_reasons, 1), 0) = 0
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A specific rejection reason (overall or item-level, min 3 characters) is required when rejecting an application.'
        USING ERRCODE = 'P0001';
    END IF;

    v_final_rejection_reason := COALESCE(
      v_clean_reason,
      array_to_string(v_rej_reasons, '; ')
    );
  END IF;

  -- Commit application and rider status (requests_enabled always stays false until driver explicitly enables)
  UPDATE public.rider_applications
  SET
    status = v_app_decision,
    reviewed_by = v_actor_id,
    reviewed_at = now(),
    rejection_reason = CASE WHEN v_app_decision = 'rejected' THEN v_final_rejection_reason ELSE NULL END,
    review_summary = p_decisions
  WHERE id = v_app.id
  RETURNING * INTO v_updated_app;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  IF v_app_decision = 'approved' THEN
    UPDATE public.riders
    SET
      application_id = v_app.id,
      approval_status = 'approved',
      approved_by = COALESCE(v_actor_id, approved_by),
      approved_at = now(),
      suspension_reason = NULL,
      approved_portrait_id = v_app.portrait_asset_id,
      rate_paise_per_km = v_app.rate_paise_per_km,
      requests_enabled = false,
      is_online = false
    WHERE id = v_rider.id
    RETURNING * INTO v_updated_rider;
  ELSE
    UPDATE public.riders
    SET
      approval_status = 'rejected',
      requests_enabled = false,
      is_online = false
    WHERE id = v_rider.id
    RETURNING * INTO v_updated_rider;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := CASE
      WHEN v_app_decision = 'approved' THEN 'driver.application_approved'
      ELSE 'driver.application_rejected'
    END,
    p_entity_type := 'rider_application',
    p_entity_id := v_app.id,
    p_before_state := jsonb_build_object(
      'status', v_app.status,
      'rider_approval_status', v_rider.approval_status,
      'approved_portrait_id', v_rider.approved_portrait_id,
      'requests_enabled', v_rider.requests_enabled
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_app.status,
      'rider_approval_status', v_updated_rider.approval_status,
      'approved_portrait_id', v_updated_rider.approved_portrait_id,
      'requests_enabled', v_updated_rider.requests_enabled,
      'decisions', p_decisions
    ),
    p_reason := COALESCE(v_clean_reason, v_final_rejection_reason)
  );

  SELECT COALESCE(max(dar.review_round), 0) + 1
  INTO v_review_round
  FROM public.driver_application_reviews dar
  WHERE dar.rider_id = v_rider.id;

  INSERT INTO public.driver_application_reviews (
    application_id,
    rider_id,
    review_round,
    decision,
    reviewer_id,
    overall_reason,
    item_decisions,
    audit_log_id
  )
  VALUES (
    v_app.id,
    v_rider.id,
    v_review_round,
    v_app_decision,
    v_actor_id,
    COALESCE(v_clean_reason, v_final_rejection_reason),
    p_decisions,
    v_audit_id
  )
  RETURNING * INTO v_review;

  RETURN jsonb_build_object(
    'application', to_jsonb(v_updated_app),
    'rider', to_jsonb(v_updated_rider),
    'review', to_jsonb(v_review),
    'audit_log_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_driver(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_driver(uuid, jsonb, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. RPC: public.admin_moderate_display_asset(...)
--    Allows admins to approve or revoke a portrait or ambulance photo post-hoc
--    with immediate display-reference revocation and audit logging.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_moderate_display_asset(
  p_asset_type text,
  p_asset_id uuid,
  p_status public.rider_approval_status,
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
  v_portrait public.driver_portraits%ROWTYPE;
  v_updated_portrait public.driver_portraits%ROWTYPE;
  v_amb_photo public.ambulance_photos%ROWTYPE;
  v_updated_amb_photo public.ambulance_photos%ROWTYPE;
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
    v_actor_role := CASE WHEN v_actor_id IS NULL THEN 'service_role' ELSE 'admin' END;
  END IF;

  IF p_asset_type NOT IN ('driver_portrait', 'ambulance_photo')
     OR p_asset_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('approved', 'rejected')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid asset_type (driver_portrait or ambulance_photo), asset_id, and status (approved or rejected) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_status = 'rejected' AND (v_clean_reason IS NULL OR char_length(v_clean_reason) < 3) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A rejection reason (min 3 characters) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_asset_type = 'driver_portrait' THEN
    SELECT * INTO v_portrait FROM public.driver_portraits WHERE id = p_asset_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Driver portrait asset not found.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.driver_portraits
    SET
      review_status = p_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN p_status = 'rejected' THEN v_clean_reason ELSE NULL END
    WHERE id = v_portrait.id
    RETURNING * INTO v_updated_portrait;

    PERFORM set_config('app.bypass_column_guard', 'on', true);
    IF p_status = 'rejected' THEN
      UPDATE public.riders
      SET
        approved_portrait_id = CASE
          WHEN approved_portrait_id = v_portrait.id THEN NULL
          ELSE approved_portrait_id
        END,
        requests_enabled = false
      WHERE id = v_portrait.rider_id;
    ELSIF v_portrait.is_current = true THEN
      UPDATE public.riders
      SET approved_portrait_id = v_portrait.id
      WHERE id = v_portrait.rider_id
        AND approval_status = 'approved';
    END IF;

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'driver.portrait_moderated',
      p_entity_type := 'driver_portrait',
      p_entity_id := v_portrait.id,
      p_before_state := jsonb_build_object('review_status', v_portrait.review_status),
      p_after_state := jsonb_build_object('review_status', v_updated_portrait.review_status),
      p_reason := v_clean_reason
    );

    RETURN jsonb_build_object(
      'asset', to_jsonb(v_updated_portrait),
      'audit_log_id', v_audit_id
    );
  ELSE
    SELECT * INTO v_amb_photo FROM public.ambulance_photos WHERE id = p_asset_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Ambulance photo asset not found.'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.ambulance_photos
    SET
      review_status = p_status,
      reviewed_by = v_actor_id,
      reviewed_at = now(),
      rejection_reason = CASE WHEN p_status = 'rejected' THEN v_clean_reason ELSE NULL END
    WHERE id = v_amb_photo.id
    RETURNING * INTO v_updated_amb_photo;

    IF p_status = 'rejected' THEN
      PERFORM set_config('app.bypass_column_guard', 'on', true);
      UPDATE public.riders
      SET requests_enabled = false
      WHERE id = v_amb_photo.rider_id;
    END IF;

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'ambulance.photo_moderated',
      p_entity_type := 'ambulance_photo',
      p_entity_id := v_amb_photo.id,
      p_before_state := jsonb_build_object('review_status', v_amb_photo.review_status),
      p_after_state := jsonb_build_object('review_status', v_updated_amb_photo.review_status),
      p_reason := v_clean_reason
    );

    RETURN jsonb_build_object(
      'asset', to_jsonb(v_updated_amb_photo),
      'audit_log_id', v_audit_id
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_display_asset(text, uuid, public.rider_approval_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_display_asset(text, uuid, public.rider_approval_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 13 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
