-- ============================================================================
-- Phase 09c: Medical aid applications (ADR-015)
-- Tables, reference sequence, RLS, private document bucket, atomic create RPC
-- and audited admin RPCs. DRAFT: built on local Supabase, pending Abu's review.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enum + reference sequence
-- ----------------------------------------------------------------------------
CREATE TYPE public.aid_application_status AS ENUM (
  'new',
  'under_verification',
  'committee_review',
  'approved',
  'partially_approved',
  'rejected',
  'paid',
  'closed'
);

CREATE SEQUENCE public.medical_aid_reference_seq START 1;

-- ----------------------------------------------------------------------------
-- 2. Tables
-- ----------------------------------------------------------------------------
CREATE TABLE public.medical_aid_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'website'
    CHECK (source IN ('website', 'phone', 'referral', 'walk_in')),

  applicant_name text NOT NULL CHECK (char_length(applicant_name) BETWEEN 2 AND 80),
  relation text NOT NULL
    CHECK (relation IN ('Self', 'Parent', 'Spouse', 'Child', 'Sibling', 'Other relative', 'Other')),
  phone text NOT NULL CHECK (phone ~ '^\+91[6-9][0-9]{9}$'),
  alt_phone text CHECK (alt_phone IS NULL OR alt_phone ~ '^\+91[6-9][0-9]{9}$'),
  email text CHECK (email IS NULL OR char_length(email) <= 254),
  city text NOT NULL CHECK (char_length(city) BETWEEN 2 AND 80),
  address text NOT NULL CHECK (char_length(address) BETWEEN 2 AND 300),

  patient_name text NOT NULL CHECK (char_length(patient_name) BETWEEN 2 AND 80),
  patient_age smallint NOT NULL CHECK (patient_age BETWEEN 0 AND 120),
  patient_gender text NOT NULL CHECK (patient_gender IN ('Female', 'Male', 'Other')),
  diagnosis text NOT NULL CHECK (char_length(diagnosis) BETWEEN 2 AND 300),
  admission_status text NOT NULL CHECK (admission_status IN ('admitted', 'scheduled')),

  hospital_name text NOT NULL CHECK (char_length(hospital_name) BETWEEN 2 AND 160),
  hospital_city text NOT NULL CHECK (char_length(hospital_city) BETWEEN 2 AND 80),
  treating_doctor text NOT NULL CHECK (char_length(treating_doctor) BETWEEN 2 AND 80),
  estimated_cost_paise bigint NOT NULL CHECK (estimated_cost_paise >= 100000),

  monthly_income_paise bigint NOT NULL CHECK (monthly_income_paise >= 0),
  family_members smallint NOT NULL CHECK (family_members BETWEEN 1 AND 30),
  amount_requested_paise bigint NOT NULL CHECK (amount_requested_paise >= 100000),
  other_support text CHECK (other_support IS NULL OR char_length(other_support) <= 500),

  urgency public.blood_request_urgency NOT NULL DEFAULT 'normal',
  status public.aid_application_status NOT NULL DEFAULT 'new',
  verifier_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,

  approved_amount_paise bigint CHECK (approved_amount_paise IS NULL OR approved_amount_paise > 0),
  decision_notes text CHECK (decision_notes IS NULL OR char_length(decision_notes) <= 1000),
  decided_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  decided_at timestamptz,

  paid_amount_paise bigint CHECK (paid_amount_paise IS NULL OR paid_amount_paise > 0),
  payment_reference text CHECK (payment_reference IS NULL OR char_length(payment_reference) BETWEEN 3 AND 80),
  paid_on date,
  paid_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,

  admin_notes text CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT medical_aid_requested_within_estimate_chk
    CHECK (amount_requested_paise <= estimated_cost_paise),
  CONSTRAINT medical_aid_approved_within_requested_chk
    CHECK (approved_amount_paise IS NULL OR approved_amount_paise <= amount_requested_paise),
  CONSTRAINT medical_aid_paid_within_approved_chk
    CHECK (paid_amount_paise IS NULL OR (approved_amount_paise IS NOT NULL AND paid_amount_paise <= approved_amount_paise))
);

CREATE INDEX idx_medical_aid_status_created
  ON public.medical_aid_applications (status, created_at DESC);
CREATE INDEX idx_medical_aid_phone
  ON public.medical_aid_applications (phone);
CREATE INDEX idx_medical_aid_patient
  ON public.medical_aid_applications (lower(patient_name), patient_age);
CREATE INDEX idx_medical_aid_user_id
  ON public.medical_aid_applications (user_id);

CREATE TRIGGER trg_medical_aid_applications_set_updated_at
  BEFORE UPDATE ON public.medical_aid_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.medical_aid_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.medical_aid_applications (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('cost_estimate', 'medical_report', 'id_income_proof')),
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  mime_type text NOT NULL
    CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_medical_aid_documents_application
  ON public.medical_aid_documents (application_id, kind);

-- ----------------------------------------------------------------------------
-- 3. RLS: read own or admin; no direct writes
-- ----------------------------------------------------------------------------
ALTER TABLE public.medical_aid_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medical_aid_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.medical_aid_applications FROM anon;
REVOKE ALL ON public.medical_aid_documents FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.medical_aid_applications FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.medical_aid_documents FROM authenticated;
REVOKE ALL ON SEQUENCE public.medical_aid_reference_seq FROM PUBLIC, anon, authenticated;

CREATE POLICY medical_aid_applications_select_own_or_admin
  ON public.medical_aid_applications
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

CREATE POLICY medical_aid_documents_select_own_or_admin
  ON public.medical_aid_documents
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.medical_aid_applications a
      WHERE a.id = application_id
        AND a.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- ----------------------------------------------------------------------------
-- 4. Private storage bucket (uploads only by the Edge Function's service role)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'medical-aid-documents',
  'medical-aid-documents',
  false,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY medical_aid_documents_storage_select_admin
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'medical-aid-documents'
    AND public.auth_is_admin()
  );

-- ----------------------------------------------------------------------------
-- 5. Internal helper: resolve the admin (or service role) actor
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.aid_require_admin_actor()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  IF current_user = 'service_role' OR v_jwt_role = 'service_role' THEN
    RETURN auth.uid();
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.auth_is_admin() THEN
    RAISE EXCEPTION '[FORBIDDEN] Admin access is required.' USING ERRCODE = 'P0001';
  END IF;
  RETURN auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.aid_require_admin_actor() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.aid_audit(
  p_actor_id uuid,
  p_action text,
  p_application_id uuid,
  p_before jsonb,
  p_after jsonb,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  PERFORM public.write_audit_log(
    p_actor_id := p_actor_id,
    p_actor_role := CASE WHEN p_actor_id IS NULL THEN 'service_role' ELSE 'admin' END,
    p_action := p_action,
    p_entity_type := 'medical_aid_application',
    p_entity_id := p_application_id,
    p_before_state := p_before,
    p_after_state := p_after,
    p_reason := p_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.aid_audit(uuid, text, uuid, jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC: create_medical_aid_application (service role only, atomic)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_medical_aid_application(
  p_application jsonb,
  p_documents jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_id uuid;
  v_reference text;
  v_doc jsonb;
  v_kinds text[];
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  IF NOT (current_user = 'service_role' OR v_jwt_role = 'service_role') THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the server may create applications.' USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_documents) <> 'array' OR jsonb_array_length(p_documents) = 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Documents are required.' USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg(DISTINCT d ->> 'kind') INTO v_kinds FROM jsonb_array_elements(p_documents) d;
  IF NOT (v_kinds @> ARRAY['cost_estimate', 'medical_report', 'id_income_proof']) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A cost estimate, medical reports and ID / income proof are all required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_id := COALESCE((p_application ->> 'id')::uuid, gen_random_uuid());
  v_reference := 'AID-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-'
    || lpad(nextval('public.medical_aid_reference_seq')::text, 4, '0');

  INSERT INTO public.medical_aid_applications (
    id, reference, user_id, source,
    applicant_name, relation, phone, alt_phone, email, city, address,
    patient_name, patient_age, patient_gender, diagnosis, admission_status,
    hospital_name, hospital_city, treating_doctor, estimated_cost_paise,
    monthly_income_paise, family_members, amount_requested_paise, other_support,
    urgency
  )
  VALUES (
    v_id,
    v_reference,
    NULLIF(p_application ->> 'user_id', '')::uuid,
    'website',
    p_application ->> 'applicant_name',
    p_application ->> 'relation',
    p_application ->> 'phone',
    NULLIF(p_application ->> 'alt_phone', ''),
    NULLIF(p_application ->> 'email', ''),
    p_application ->> 'city',
    p_application ->> 'address',
    p_application ->> 'patient_name',
    (p_application ->> 'patient_age')::smallint,
    p_application ->> 'patient_gender',
    p_application ->> 'diagnosis',
    p_application ->> 'admission_status',
    p_application ->> 'hospital_name',
    p_application ->> 'hospital_city',
    p_application ->> 'treating_doctor',
    (p_application ->> 'estimated_cost_paise')::bigint,
    (p_application ->> 'monthly_income_paise')::bigint,
    (p_application ->> 'family_members')::smallint,
    (p_application ->> 'amount_requested_paise')::bigint,
    NULLIF(p_application ->> 'other_support', ''),
    CASE WHEN p_application ->> 'admission_status' = 'admitted'
      THEN 'urgent'::public.blood_request_urgency
      ELSE 'normal'::public.blood_request_urgency END
  );

  FOR v_doc IN SELECT * FROM jsonb_array_elements(p_documents)
  LOOP
    INSERT INTO public.medical_aid_documents (
      application_id, kind, storage_path, file_name, mime_type, size_bytes
    )
    VALUES (
      v_id,
      v_doc ->> 'kind',
      v_doc ->> 'storage_path',
      v_doc ->> 'file_name',
      v_doc ->> 'mime_type',
      (v_doc ->> 'size_bytes')::integer
    );
  END LOOP;

  PERFORM public.aid_audit(
    NULL, 'medical_aid.created', v_id, NULL,
    jsonb_build_object('reference', v_reference, 'status', 'new',
      'documents', jsonb_array_length(p_documents))
  );

  RETURN jsonb_build_object('id', v_id, 'reference', v_reference, 'status', 'new');
EXCEPTION
  WHEN check_violation OR not_null_violation OR invalid_text_representation THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Application details are invalid.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.create_medical_aid_application(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_medical_aid_application(jsonb, jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. RPC: admin_update_aid_application_status
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_aid_application_status(
  p_id uuid,
  p_status public.aid_application_status,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid := public.aid_require_admin_actor();
  v_notes text := NULLIF(trim(COALESCE(p_notes, '')), '');
  v_app public.medical_aid_applications%ROWTYPE;
  v_allowed boolean;
  v_before public.aid_application_status;
BEGIN
  IF p_id IS NULL OR p_status IS NULL OR (v_notes IS NOT NULL AND length(v_notes) > 1000) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Application, status and optional notes (<= 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_app FROM public.medical_aid_applications WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Application not found.' USING ERRCODE = 'P0001';
  END IF;

  IF v_app.status = p_status THEN
    RETURN jsonb_build_object('application', to_jsonb(v_app), 'updated', false);
  END IF;
  v_before := v_app.status;

  v_allowed := CASE
    WHEN p_status = 'closed' THEN v_app.status NOT IN ('rejected', 'closed')
    WHEN p_status = 'under_verification' THEN v_app.status = 'new'
    WHEN p_status = 'committee_review' THEN v_app.status = 'under_verification'
    ELSE false
  END;
  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot move an application from % to %.', v_app.status, p_status
      USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'closed' AND v_notes IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A note is required to close an application.' USING ERRCODE = 'P0001';
  END IF;

  IF p_status = 'committee_review' AND (
    SELECT count(*) FROM jsonb_each(v_app.checklist) c WHERE (c.value ->> 'done')::boolean
  ) < 6 THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Complete the verification checklist first.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.medical_aid_applications
  SET status = p_status,
      verifier_id = CASE WHEN p_status = 'under_verification'
        THEN COALESCE(verifier_id, v_actor) ELSE verifier_id END,
      admin_notes = COALESCE(v_notes, admin_notes)
  WHERE id = p_id
  RETURNING * INTO v_app;

  PERFORM public.aid_audit(
    v_actor, 'medical_aid.status_updated', p_id,
    jsonb_build_object('status', v_before),
    jsonb_build_object('status', p_status),
    v_notes
  );

  RETURN jsonb_build_object('application', to_jsonb(v_app), 'updated', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_aid_application_status(uuid, public.aid_application_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_aid_application_status(uuid, public.aid_application_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. RPC: admin_set_aid_checklist_item
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_aid_checklist_item(
  p_id uuid,
  p_key text,
  p_done boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid := public.aid_require_admin_actor();
  v_app public.medical_aid_applications%ROWTYPE;
BEGIN
  IF p_id IS NULL OR p_done IS NULL OR p_key IS NULL OR p_key NOT IN (
    'identity', 'admission', 'cost_estimate', 'income', 'hospital_account', 'no_duplicate'
  ) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Unknown checklist item.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_app FROM public.medical_aid_applications WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Application not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_app.status NOT IN ('new', 'under_verification', 'committee_review') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] The checklist is locked once a decision is made.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.medical_aid_applications
  SET checklist = checklist || jsonb_build_object(
        p_key,
        jsonb_build_object('done', p_done, 'by', v_actor, 'at', now())
      ),
      status = CASE WHEN status = 'new' THEN 'under_verification'::public.aid_application_status ELSE status END,
      verifier_id = COALESCE(verifier_id, v_actor)
  WHERE id = p_id
  RETURNING * INTO v_app;

  PERFORM public.aid_audit(
    v_actor, 'medical_aid.checklist_updated', p_id, NULL,
    jsonb_build_object('item', p_key, 'done', p_done)
  );

  RETURN jsonb_build_object('checklist', v_app.checklist, 'status', v_app.status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_aid_checklist_item(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_aid_checklist_item(uuid, text, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. RPC: admin_review_aid_document
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_aid_document(
  p_document_id uuid,
  p_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid := public.aid_require_admin_actor();
  v_doc public.medical_aid_documents%ROWTYPE;
  v_before text;
BEGIN
  IF p_document_id IS NULL OR p_status NOT IN ('pending', 'verified', 'rejected') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Document and a valid status are required.' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_doc FROM public.medical_aid_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Document not found.' USING ERRCODE = 'P0001';
  END IF;
  v_before := v_doc.status;

  UPDATE public.medical_aid_documents
  SET status = p_status,
      reviewed_by = v_actor,
      reviewed_at = now()
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  PERFORM public.aid_audit(
    v_actor, 'medical_aid.document_reviewed', v_doc.application_id,
    jsonb_build_object('document_id', v_doc.id, 'status', v_before),
    jsonb_build_object('document_id', v_doc.id, 'kind', v_doc.kind, 'status', p_status)
  );

  RETURN to_jsonb(v_doc);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_aid_document(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_aid_document(uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. RPC: admin_record_aid_decision
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_aid_decision(
  p_id uuid,
  p_decision public.aid_application_status,
  p_approved_amount_paise bigint,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid := public.aid_require_admin_actor();
  v_notes text := NULLIF(trim(COALESCE(p_notes, '')), '');
  v_app public.medical_aid_applications%ROWTYPE;
BEGIN
  IF p_id IS NULL OR p_decision NOT IN ('approved', 'partially_approved', 'rejected')
     OR (v_notes IS NOT NULL AND length(v_notes) > 1000) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Decision must be approved, partially approved or rejected.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_app FROM public.medical_aid_applications WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Application not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_app.status <> 'committee_review' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Only cases in committee review can be decided.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'rejected' THEN
    IF v_notes IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] A reason is required to reject an application.' USING ERRCODE = 'P0001';
    END IF;
  ELSIF p_approved_amount_paise IS NULL OR p_approved_amount_paise <= 0
     OR p_approved_amount_paise > v_app.amount_requested_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] The sanctioned amount must be more than zero and not more than the amount requested.'
      USING ERRCODE = 'P0001';
  ELSIF p_decision = 'approved' AND p_approved_amount_paise <> v_app.amount_requested_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Use "partially approved" when sanctioning less than requested.'
      USING ERRCODE = 'P0001';
  ELSIF p_decision = 'partially_approved' AND p_approved_amount_paise = v_app.amount_requested_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Use "approved" when sanctioning the full amount.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.medical_aid_applications
  SET status = p_decision,
      approved_amount_paise = CASE WHEN p_decision = 'rejected' THEN NULL ELSE p_approved_amount_paise END,
      decision_notes = v_notes,
      decided_by = v_actor,
      decided_at = now()
  WHERE id = p_id
  RETURNING * INTO v_app;

  PERFORM public.aid_audit(
    v_actor, 'medical_aid.decided', p_id,
    jsonb_build_object('status', 'committee_review'),
    jsonb_build_object('status', p_decision, 'approved_amount_paise', v_app.approved_amount_paise),
    v_notes
  );

  RETURN jsonb_build_object('application', to_jsonb(v_app));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_aid_decision(uuid, public.aid_application_status, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_aid_decision(uuid, public.aid_application_status, bigint, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 11. RPC: admin_record_aid_payment (always to the hospital)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_aid_payment(
  p_id uuid,
  p_amount_paise bigint,
  p_reference text,
  p_paid_on date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor uuid := public.aid_require_admin_actor();
  v_ref text := NULLIF(trim(COALESCE(p_reference, '')), '');
  v_app public.medical_aid_applications%ROWTYPE;
BEGIN
  IF p_id IS NULL OR v_ref IS NULL OR length(v_ref) NOT BETWEEN 3 AND 80
     OR p_paid_on IS NULL OR p_paid_on > (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A bank reference and a payment date (not in the future) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_app FROM public.medical_aid_applications WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Application not found.' USING ERRCODE = 'P0001';
  END IF;
  IF v_app.status NOT IN ('approved', 'partially_approved') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Only approved cases can be paid.' USING ERRCODE = 'P0001';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 OR p_amount_paise > v_app.approved_amount_paise THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] The amount paid must be more than zero and not more than the sanctioned amount.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.medical_aid_applications
  SET status = 'paid',
      paid_amount_paise = p_amount_paise,
      payment_reference = v_ref,
      paid_on = p_paid_on,
      paid_by = v_actor
  WHERE id = p_id
  RETURNING * INTO v_app;

  PERFORM public.aid_audit(
    v_actor, 'medical_aid.paid', p_id,
    NULL,
    jsonb_build_object('status', 'paid', 'paid_amount_paise', p_amount_paise,
      'payment_reference', v_ref, 'paid_on', p_paid_on)
  );

  RETURN jsonb_build_object('application', to_jsonb(v_app));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_aid_payment(uuid, bigint, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_aid_payment(uuid, bigint, text, date) TO authenticated, service_role;
