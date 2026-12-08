-- ============================================================================
-- Phase 2, Migration 2: Rider Applications, Riders, Documents & Locations
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rider Applications (Public Web + Mobile App)
-- ----------------------------------------------------------------------------
CREATE TABLE public.rider_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  city_area text NOT NULL,
  vehicle_number text NOT NULL,
  vehicle_type text NOT NULL,
  driving_license_number text NOT NULL,
  experience_years smallint CHECK (
    experience_years IS NULL OR (experience_years >= 0 AND experience_years <= 60)
  ),
  notes text,
  status public.rider_approval_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  source text NOT NULL CHECK (source IN ('public_web', 'mobile_app')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_rider_applications_status_created
  ON public.rider_applications (status, created_at DESC);
CREATE INDEX idx_rider_applications_user_id
  ON public.rider_applications (user_id);
CREATE INDEX idx_rider_applications_phone
  ON public.rider_applications (phone);

CREATE TRIGGER trg_rider_applications_set_updated_at
  BEFORE UPDATE ON public.rider_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Operational Riders
-- ----------------------------------------------------------------------------
CREATE TABLE public.riders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles (id) ON DELETE RESTRICT,
  application_id uuid REFERENCES public.rider_applications (id) ON DELETE SET NULL,
  approval_status public.rider_approval_status NOT NULL DEFAULT 'pending',
  approved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  approved_at timestamptz,
  suspension_reason text,
  vehicle_number text NOT NULL,
  vehicle_type text NOT NULL,
  vehicle_model text,
  driving_license_number text NOT NULL,
  emergency_contact_phone text,
  is_online boolean NOT NULL DEFAULT false,
  last_online_at timestamptz,
  subscription_status public.subscription_status NOT NULL DEFAULT 'none',
  subscription_valid_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_riders_approval_online
  ON public.riders (approval_status, is_online);
CREATE INDEX idx_riders_subscription
  ON public.riders (subscription_status, subscription_valid_until);

CREATE TRIGGER trg_riders_set_updated_at
  BEFORE UPDATE ON public.riders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Reject unauthorized modifications to protected rider governance/subscription columns.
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

  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
     OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
     OR NEW.subscription_valid_until IS DISTINCT FROM OLD.subscription_valid_until
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_riders_guard_protected_columns
  BEFORE UPDATE ON public.riders
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_rider_protected_columns();

-- ----------------------------------------------------------------------------
-- 3. Rider KYC & Vehicle Documents
-- ----------------------------------------------------------------------------
CREATE TABLE public.rider_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE CASCADE,
  document_type public.rider_document_type NOT NULL,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  verification_status public.document_verification_status NOT NULL DEFAULT 'pending',
  verified_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_rider_documents_rider_type
  ON public.rider_documents (rider_id, document_type);
CREATE INDEX idx_rider_documents_verification_status
  ON public.rider_documents (verification_status);

CREATE TRIGGER trg_rider_documents_set_updated_at
  BEFORE UPDATE ON public.rider_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Single-Row Live Rider Locations (PostGIS)
-- ----------------------------------------------------------------------------
CREATE TABLE public.rider_locations (
  rider_id uuid PRIMARY KEY REFERENCES public.riders (id) ON DELETE CASCADE,
  location extensions.geography(Point, 4326) NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  heading real CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360)),
  speed_mps real CHECK (speed_mps IS NULL OR speed_mps >= 0),
  accuracy_meters real CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_rider_locations_gist
  ON public.rider_locations USING GIST (location);
CREATE INDEX idx_rider_locations_updated_at
  ON public.rider_locations (updated_at DESC);

CREATE OR REPLACE FUNCTION public.sync_rider_location_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.longitude, NEW.latitude),
      4326
    )::extensions.geography;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rider_locations_sync_geography
  BEFORE INSERT OR UPDATE ON public.rider_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_rider_location_geography();
