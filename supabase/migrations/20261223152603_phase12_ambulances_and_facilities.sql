-- ============================================================================
-- Phase 12, Migration 2 (Task 12.2): Pending Rider Identity Allocation,
-- Ambulances, Facility Catalogue, Assignments & Legacy Vehicle Review Queue
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enums
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.ambulance_category AS ENUM ('basic', 'medium', 'advanced');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Extend public.riders for V2 Owned Pending Identity Drafts
-- ----------------------------------------------------------------------------
ALTER TABLE public.riders
  ALTER COLUMN vehicle_number DROP NOT NULL,
  ALTER COLUMN vehicle_type DROP NOT NULL,
  ALTER COLUMN driving_license_number DROP NOT NULL;

ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS requests_enabled boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_riders_requests_enabled
  ON public.riders (approval_status, requests_enabled);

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
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider governance and commission columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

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
-- 3. RPC: public.ensure_pending_rider_identity()
--    Allocates an owned pending riders identity on first draft without
--    granting active driver privileges (approval_status = 'pending',
--    requests_enabled = false, is_online = false).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ensure_pending_rider_identity()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_created boolean := false;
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

    v_created := FOUND;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_user_id
    FOR UPDATE;
  END IF;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'user_id', v_rider.user_id,
    'approval_status', v_rider.approval_status,
    'requests_enabled', v_rider.requests_enabled,
    'is_online', v_rider.is_online,
    'created', v_created
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_pending_rider_identity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_pending_rider_identity() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Ambulances Table, Constraints & Triggers
-- ----------------------------------------------------------------------------
CREATE TABLE public.ambulances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  registration_number text NOT NULL UNIQUE CHECK (registration_number ~ '^[A-Z0-9]{4,20}$'),
  model text NOT NULL CHECK (char_length(trim(model)) BETWEEN 2 AND 120),
  category public.ambulance_category NOT NULL,
  review_status public.rider_approval_status NOT NULL DEFAULT 'pending',
  is_primary boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_ambulances_one_approved_primary_per_rider
  ON public.ambulances (rider_id)
  WHERE review_status = 'approved' AND is_primary = true;

CREATE INDEX idx_ambulances_rider_status
  ON public.ambulances (rider_id, review_status);

CREATE TRIGGER trg_ambulances_set_updated_at
  BEFORE UPDATE ON public.ambulances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.guard_ambulance_owner_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF NEW.rider_id IS DISTINCT FROM OLD.rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Ambulance ownership cannot be transferred to another driver.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_ambulances_guard_owner_immutable
  BEFORE UPDATE ON public.ambulances
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_ambulance_owner_immutable();

ALTER TABLE public.ambulances ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ambulances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ambulances TO authenticated, service_role;
GRANT ALL ON TABLE public.ambulances TO service_role;

CREATE POLICY ambulances_select_own_or_admin
  ON public.ambulances
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 5. Ambulance Facility Catalogue & Assignments
-- ----------------------------------------------------------------------------
CREATE TABLE public.ambulance_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (
    code ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$'
    AND char_length(code) BETWEEN 2 AND 64
  ),
  label text NOT NULL UNIQUE CHECK (char_length(trim(label)) BETWEEN 2 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ambulance_facilities_active_label
  ON public.ambulance_facilities (is_active, label);

CREATE TRIGGER trg_ambulance_facilities_set_updated_at
  BEFORE UPDATE ON public.ambulance_facilities
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ambulance_facilities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ambulance_facilities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ambulance_facilities TO authenticated, service_role;
GRANT ALL ON TABLE public.ambulance_facilities TO service_role;

CREATE POLICY ambulance_facilities_select_active_or_admin
  ON public.ambulance_facilities
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (is_active = true AND public.auth_is_active_user())
  );

CREATE TABLE public.ambulance_facility_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ambulance_id uuid NOT NULL REFERENCES public.ambulances (id) ON DELETE CASCADE,
  facility_id uuid NOT NULL REFERENCES public.ambulance_facilities (id) ON DELETE RESTRICT,
  verification_status public.document_verification_status NOT NULL DEFAULT 'pending',
  verified_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_ambulance_facility_assignments_pair UNIQUE (ambulance_id, facility_id)
);

CREATE INDEX idx_ambulance_facility_assignments_verified
  ON public.ambulance_facility_assignments (ambulance_id, facility_id)
  WHERE verification_status = 'verified';

CREATE TRIGGER trg_ambulance_facility_assignments_set_updated_at
  BEFORE UPDATE ON public.ambulance_facility_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ambulance_facility_assignments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ambulance_facility_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ambulance_facility_assignments TO authenticated, service_role;
GRANT ALL ON TABLE public.ambulance_facility_assignments TO service_role;

CREATE POLICY ambulance_facility_assignments_select_own_or_admin
  ON public.ambulance_facility_assignments
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.ambulances a
      WHERE a.id = ambulance_id
        AND a.rider_id = public.auth_current_rider_id()
    )
  );

-- ----------------------------------------------------------------------------
-- 6. Seed Default Ambulance Facilities Catalogue (Idempotent)
-- ----------------------------------------------------------------------------
INSERT INTO public.ambulance_facilities (code, label, is_active)
VALUES
  ('oxygen', 'Oxygen Cylinder', true),
  ('stretcher', 'Patient Stretcher', true),
  ('first_aid', 'First Aid Kit', true),
  ('suction', 'Suction Unit', true),
  ('ecg_monitor', 'ECG Monitor', true),
  ('defibrillator', 'Defibrillator (AED)', true),
  ('ventilator', 'Portable Ventilator', true),
  ('paramedic', 'Trained Paramedic', true),
  ('ac', 'Air Conditioned Cabin', true),
  ('wheelchair_ramp', 'Wheelchair Ramp', true)
ON CONFLICT (code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. RPC: public.list_facilities(p_page, p_page_size)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_facilities(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 50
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
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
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

  IF NOT v_is_service_role THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.ambulance_facilities af
  WHERE af.is_active = true;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'code', sub.code,
        'label', sub.label
      )
      ORDER BY sub.label ASC, sub.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT af.id, af.code, af.label
    FROM public.ambulance_facilities af
    WHERE af.is_active = true
    ORDER BY af.label ASC, af.id ASC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  ) AS sub;

  RETURN jsonb_build_object(
    'items', v_items,
    'pagination', jsonb_build_object(
      'page', p_page,
      'page_size', p_page_size,
      'total', v_total,
      'total_pages', v_total_pages
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_facilities(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_facilities(integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. RPC: public.register_ambulance(...)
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

  -- Ensure caller has an owned pending rider identity without granting privileges.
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
-- 9. Legacy Vehicle Pending Review Queue (No Auto-Inference of Category/Facilities)
-- ----------------------------------------------------------------------------
CREATE TABLE public.legacy_vehicle_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid REFERENCES public.riders (id) ON DELETE RESTRICT,
  application_id uuid REFERENCES public.rider_applications (id) ON DELETE SET NULL,
  legacy_vehicle_number text NOT NULL,
  normalized_registration_number text NOT NULL,
  legacy_vehicle_type text NOT NULL,
  legacy_vehicle_model text,
  review_status public.rider_approval_status NOT NULL DEFAULT 'pending',
  mapped_ambulance_id uuid REFERENCES public.ambulances (id) ON DELETE SET NULL,
  assigned_category public.ambulance_category,
  conflict_reason text,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT legacy_vehicle_reviews_source_chk CHECK (
    rider_id IS NOT NULL OR application_id IS NOT NULL
  )
);

CREATE UNIQUE INDEX idx_legacy_vehicle_reviews_one_per_rider
  ON public.legacy_vehicle_reviews (rider_id)
  WHERE rider_id IS NOT NULL;

CREATE UNIQUE INDEX idx_legacy_vehicle_reviews_one_per_app
  ON public.legacy_vehicle_reviews (application_id)
  WHERE rider_id IS NULL AND application_id IS NOT NULL;

CREATE INDEX idx_legacy_vehicle_reviews_status_created
  ON public.legacy_vehicle_reviews (review_status, created_at DESC);

CREATE TRIGGER trg_legacy_vehicle_reviews_set_updated_at
  BEFORE UPDATE ON public.legacy_vehicle_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.legacy_vehicle_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.legacy_vehicle_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.legacy_vehicle_reviews TO authenticated, service_role;
GRANT ALL ON TABLE public.legacy_vehicle_reviews TO service_role;

CREATE POLICY legacy_vehicle_reviews_select_own_or_admin
  ON public.legacy_vehicle_reviews
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

CREATE OR REPLACE FUNCTION public.enqueue_legacy_vehicles_for_review()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_enqueued_riders integer := 0;
  v_enqueued_apps integer := 0;
  v_total_pending integer := 0;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
    OR (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role IS NULL)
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
  END IF;

  WITH inserted_riders AS (
    INSERT INTO public.legacy_vehicle_reviews (
      rider_id,
      application_id,
      legacy_vehicle_number,
      normalized_registration_number,
      legacy_vehicle_type,
      legacy_vehicle_model,
      review_status,
      mapped_ambulance_id,
      assigned_category,
      conflict_reason
    )
    SELECT
      r.id,
      r.application_id,
      r.vehicle_number,
      upper(regexp_replace(trim(r.vehicle_number), '[\s\-_]+', '', 'g')),
      r.vehicle_type,
      r.vehicle_model,
      'pending'::public.rider_approval_status,
      NULL,
      NULL,
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM public.ambulances a
          WHERE a.registration_number = upper(regexp_replace(trim(r.vehicle_number), '[\s\-_]+', '', 'g'))
            AND a.rider_id <> r.id
        )
        OR EXISTS (
          SELECT 1
          FROM public.riders r2
          WHERE r2.id <> r.id
            AND r2.vehicle_number IS NOT NULL
            AND upper(regexp_replace(trim(r2.vehicle_number), '[\s\-_]+', '', 'g'))
              = upper(regexp_replace(trim(r.vehicle_number), '[\s\-_]+', '', 'g'))
        )
        THEN 'duplicate_normalized_registration_requires_admin_review'
        ELSE NULL
      END
    FROM public.riders r
    WHERE r.vehicle_number IS NOT NULL
      AND trim(r.vehicle_number) <> ''
      AND r.vehicle_type IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.legacy_vehicle_reviews lvr
        WHERE lvr.rider_id = r.id
      )
    ON CONFLICT DO NOTHING
    RETURNING id
  )
  SELECT count(*)::integer INTO v_enqueued_riders FROM inserted_riders;

  WITH inserted_apps AS (
    INSERT INTO public.legacy_vehicle_reviews (
      rider_id,
      application_id,
      legacy_vehicle_number,
      normalized_registration_number,
      legacy_vehicle_type,
      legacy_vehicle_model,
      review_status,
      mapped_ambulance_id,
      assigned_category,
      conflict_reason
    )
    SELECT
      NULL,
      ra.id,
      ra.vehicle_number,
      upper(regexp_replace(trim(ra.vehicle_number), '[\s\-_]+', '', 'g')),
      ra.vehicle_type,
      NULL,
      'pending'::public.rider_approval_status,
      NULL,
      NULL,
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM public.ambulances a
          WHERE a.registration_number = upper(regexp_replace(trim(ra.vehicle_number), '[\s\-_]+', '', 'g'))
        )
        OR EXISTS (
          SELECT 1
          FROM public.riders r2
          WHERE r2.vehicle_number IS NOT NULL
            AND upper(regexp_replace(trim(r2.vehicle_number), '[\s\-_]+', '', 'g'))
              = upper(regexp_replace(trim(ra.vehicle_number), '[\s\-_]+', '', 'g'))
        )
        THEN 'duplicate_normalized_registration_requires_admin_review'
        ELSE NULL
      END
    FROM public.rider_applications ra
    WHERE ra.vehicle_number IS NOT NULL
      AND trim(ra.vehicle_number) <> ''
      AND ra.vehicle_type IS NOT NULL
      AND ra.status IN ('pending', 'approved')
      AND NOT EXISTS (
        SELECT 1
        FROM public.riders r
        WHERE (ra.user_id IS NOT NULL AND r.user_id = ra.user_id)
           OR r.application_id = ra.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.legacy_vehicle_reviews lvr
        WHERE lvr.application_id = ra.id
      )
    ON CONFLICT DO NOTHING
    RETURNING id
  )
  SELECT count(*)::integer INTO v_enqueued_apps FROM inserted_apps;

  SELECT count(*)::integer
  INTO v_total_pending
  FROM public.legacy_vehicle_reviews
  WHERE review_status = 'pending';

  RETURN jsonb_build_object(
    'enqueued_riders_count', v_enqueued_riders,
    'enqueued_applications_count', v_enqueued_apps,
    'total_pending_count', v_total_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_legacy_vehicles_for_review() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_legacy_vehicles_for_review() TO authenticated, service_role;

-- Populate pending legacy vehicle review queue for existing historical records
SELECT public.enqueue_legacy_vehicles_for_review();

-- ----------------------------------------------------------------------------
-- 10. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 12 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
