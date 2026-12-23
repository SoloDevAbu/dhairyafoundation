-- ============================================================================
-- Phase 13, Migration 1 (Task 13.1): Separate Private KYC & Display Uploads
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Private Storage Bucket for Moderated Display Images (driver-display-media)
--    Strictly separate from private KYC bucket (`rider-documents`).
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'driver-display-media',
  'driver-display-media',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS driver_display_media_storage_select ON storage.objects;
CREATE POLICY driver_display_media_storage_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'driver-display-media'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.auth_is_admin()
    )
  );

DROP POLICY IF EXISTS driver_display_media_storage_insert ON storage.objects;
CREATE POLICY driver_display_media_storage_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'driver-display-media'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- ----------------------------------------------------------------------------
-- 2. Driver Display Portrait Assets (`driver_portraits`)
--    Separate from private `rider_documents` even when both contain portraits.
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_portraits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  version integer NOT NULL CHECK (version >= 1),
  review_status public.rider_approval_status NOT NULL DEFAULT 'pending' CHECK (
    review_status IN ('pending', 'approved', 'rejected')
  ),
  is_current boolean NOT NULL DEFAULT true,
  superseded_at timestamptz,
  superseded_by_id uuid REFERENCES public.driver_portraits (id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_driver_portraits_rider_version UNIQUE (rider_id, version)
);

CREATE UNIQUE INDEX idx_driver_portraits_one_current_per_rider
  ON public.driver_portraits (rider_id)
  WHERE is_current = true;

CREATE UNIQUE INDEX idx_driver_portraits_one_approved_current_per_rider
  ON public.driver_portraits (rider_id)
  WHERE review_status = 'approved' AND is_current = true;

CREATE INDEX idx_driver_portraits_rider_created
  ON public.driver_portraits (rider_id, created_at DESC);

CREATE TRIGGER trg_driver_portraits_set_updated_at
  BEFORE UPDATE ON public.driver_portraits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.driver_portraits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_portraits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_portraits TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_portraits TO service_role;

CREATE POLICY driver_portraits_select_own_or_admin
  ON public.driver_portraits
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 3. Ambulance Display Photo Assets (`ambulance_photos`)
-- ----------------------------------------------------------------------------
CREATE TABLE public.ambulance_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ambulance_id uuid NOT NULL REFERENCES public.ambulances (id) ON DELETE RESTRICT,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  version integer NOT NULL CHECK (version >= 1),
  review_status public.rider_approval_status NOT NULL DEFAULT 'pending' CHECK (
    review_status IN ('pending', 'approved', 'rejected')
  ),
  is_current boolean NOT NULL DEFAULT true,
  superseded_at timestamptz,
  superseded_by_id uuid REFERENCES public.ambulance_photos (id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_ambulance_photos_vehicle_version UNIQUE (ambulance_id, version)
);

CREATE UNIQUE INDEX idx_ambulance_photos_one_current_per_vehicle
  ON public.ambulance_photos (ambulance_id)
  WHERE is_current = true;

CREATE UNIQUE INDEX idx_ambulance_photos_one_approved_current_per_vehicle
  ON public.ambulance_photos (ambulance_id)
  WHERE review_status = 'approved' AND is_current = true;

CREATE INDEX idx_ambulance_photos_rider_created
  ON public.ambulance_photos (rider_id, created_at DESC);

CREATE TRIGGER trg_ambulance_photos_set_updated_at
  BEFORE UPDATE ON public.ambulance_photos
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ambulance_photos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ambulance_photos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ambulance_photos TO authenticated, service_role;
GRANT ALL ON TABLE public.ambulance_photos TO service_role;

CREATE POLICY ambulance_photos_select_own_or_admin
  ON public.ambulance_photos
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 4. Reference Approved Portrait Separately on `public.riders`
-- ----------------------------------------------------------------------------
ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS approved_portrait_id uuid REFERENCES public.driver_portraits (id) ON DELETE SET NULL;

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
     OR NEW.approved_portrait_id IS DISTINCT FROM OLD.approved_portrait_id
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider governance, portrait, rate, and commission columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Update `register_rider_document` to Support Owned Pending Rider Drafts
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

  -- Allocate owned pending rider identity on first draft if missing.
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
    RAISE EXCEPTION '[FORBIDDEN] Suspended riders cannot register documents.'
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

  -- Material change: replacing a required KYC document pauses new V2 invitations until reviewed.
  IF p_document_type IN ('driving_license', 'aadhaar_or_id', 'vehicle_rc', 'vehicle_insurance', 'ambulance_permit')
     AND v_rider.requests_enabled = true
  THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);
    UPDATE public.riders
    SET requests_enabled = false
    WHERE id = v_rider.id;
  END IF;

  RETURN to_jsonb(v_doc);
END;
$$;

REVOKE ALL ON FUNCTION public.register_rider_document(public.rider_document_type, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_rider_document(public.rider_document_type, text, text, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.register_driver_portrait_upload(...)
--    Versioned display portrait upload registration (invalidates prior
--    approved portrait reference while preserving prior review records).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_driver_portrait_upload(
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
  v_next_version integer;
  v_prev_portrait_id uuid;
  v_portrait public.driver_portraits%ROWTYPE;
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

  v_storage_path := trim(COALESCE(p_storage_path, ''));
  v_mime_type := lower(trim(COALESCE(p_mime_type, '')));
  v_expected_prefix := v_user_id::text || '/driver-portrait/';

  IF v_storage_path = ''
     OR left(v_storage_path, 1) = '/'
     OR position('..' IN v_storage_path) > 0
     OR v_storage_path NOT LIKE (v_expected_prefix || '_%')
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Driver portrait storage path must reside within your own display folder.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp')
     OR p_file_size_bytes IS NULL
     OR p_file_size_bytes < 1
     OR p_file_size_bytes > 5242880
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid driver portrait MIME type or file size (max 5 MB).'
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
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot upload display portraits.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(max(dp.version), 0) + 1
  INTO v_next_version
  FROM public.driver_portraits dp
  WHERE dp.rider_id = v_rider.id;

  -- Invalidate prior display current flag and rider approved reference while preserving review history.
  UPDATE public.driver_portraits
  SET
    is_current = false,
    superseded_at = COALESCE(superseded_at, now())
  WHERE rider_id = v_rider.id
    AND is_current = true
  RETURNING id INTO v_prev_portrait_id;

  PERFORM set_config('app.bypass_column_guard', 'on', true);
  UPDATE public.riders
  SET
    approved_portrait_id = NULL,
    requests_enabled = false
  WHERE id = v_rider.id;

  BEGIN
    INSERT INTO public.driver_portraits (
      rider_id,
      storage_path,
      mime_type,
      file_size_bytes,
      version,
      review_status,
      is_current
    )
    VALUES (
      v_rider.id,
      v_storage_path,
      v_mime_type,
      p_file_size_bytes,
      v_next_version,
      'pending',
      true
    )
    RETURNING * INTO v_portrait;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] A driver portrait with this storage path is already registered.'
        USING ERRCODE = 'P0001';
  END;

  IF v_prev_portrait_id IS NOT NULL THEN
    UPDATE public.driver_portraits
    SET superseded_by_id = v_portrait.id
    WHERE id = v_prev_portrait_id;
  END IF;

  RETURN to_jsonb(v_portrait);
END;
$$;

REVOKE ALL ON FUNCTION public.register_driver_portrait_upload(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_driver_portrait_upload(text, text, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. RPC: public.register_ambulance_photo_upload(...)
--    Versioned display vehicle photo upload registration (invalidates prior
--    current flag while preserving prior review records).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_ambulance_photo_upload(
  p_ambulance_id uuid,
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
  v_ambulance public.ambulances%ROWTYPE;
  v_storage_path text;
  v_mime_type text;
  v_expected_prefix text;
  v_next_version integer;
  v_prev_photo_id uuid;
  v_photo public.ambulance_photos%ROWTYPE;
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

  IF p_ambulance_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Ambulance ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_storage_path := trim(COALESCE(p_storage_path, ''));
  v_mime_type := lower(trim(COALESCE(p_mime_type, '')));
  v_expected_prefix := v_user_id::text || '/ambulance-photo/' || p_ambulance_id::text || '/';

  IF v_storage_path = ''
     OR left(v_storage_path, 1) = '/'
     OR position('..' IN v_storage_path) > 0
     OR v_storage_path NOT LIKE (v_expected_prefix || '_%')
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Ambulance photo storage path must reside within your own vehicle folder.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp')
     OR p_file_size_bytes IS NULL
     OR p_file_size_bytes < 1
     OR p_file_size_bytes > 5242880
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid ambulance photo MIME type or file size (max 5 MB).'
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

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_ambulance.rider_id
  FOR UPDATE;

  IF NOT FOUND OR v_rider.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You cannot upload photos for another driver''s ambulance.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.approval_status = 'suspended' THEN
    RAISE EXCEPTION '[FORBIDDEN] Suspended drivers cannot upload ambulance photos.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(max(ap.version), 0) + 1
  INTO v_next_version
  FROM public.ambulance_photos ap
  WHERE ap.ambulance_id = v_ambulance.id;

  UPDATE public.ambulance_photos
  SET
    is_current = false,
    superseded_at = COALESCE(superseded_at, now())
  WHERE ambulance_id = v_ambulance.id
    AND is_current = true
  RETURNING id INTO v_prev_photo_id;

  IF v_ambulance.is_primary = true AND v_rider.requests_enabled = true THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);
    UPDATE public.riders
    SET requests_enabled = false
    WHERE id = v_rider.id;
  END IF;

  BEGIN
    INSERT INTO public.ambulance_photos (
      ambulance_id,
      rider_id,
      storage_path,
      mime_type,
      file_size_bytes,
      version,
      review_status,
      is_current
    )
    VALUES (
      v_ambulance.id,
      v_rider.id,
      v_storage_path,
      v_mime_type,
      p_file_size_bytes,
      v_next_version,
      'pending',
      true
    )
    RETURNING * INTO v_photo;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] An ambulance photo with this storage path is already registered.'
        USING ERRCODE = 'P0001';
  END;

  IF v_prev_photo_id IS NOT NULL THEN
    UPDATE public.ambulance_photos
    SET superseded_by_id = v_photo.id
    WHERE id = v_prev_photo_id;
  END IF;

  RETURN to_jsonb(v_photo);
END;
$$;

REVOKE ALL ON FUNCTION public.register_ambulance_photo_upload(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_ambulance_photo_upload(uuid, text, text, integer) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 13 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
