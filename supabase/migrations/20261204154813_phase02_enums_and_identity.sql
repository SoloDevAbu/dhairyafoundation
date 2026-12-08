-- ============================================================================
-- Phase 2, Migration 1: Custom Enums, Profiles, Auth Trigger, Audit Logs & Settings
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Domain Enums (19 total per docs/database-design.md §2 & Addendum A)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('user', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.account_status AS ENUM ('active', 'suspended', 'deactivated');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.rider_approval_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.rider_document_type AS ENUM (
    'driving_license',
    'aadhaar_or_id',
    'vehicle_rc',
    'vehicle_insurance',
    'ambulance_permit',
    'profile_photo'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.document_verification_status AS ENUM ('pending', 'verified', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM (
    'none',
    'created',
    'authenticated',
    'active',
    'pending',
    'halted',
    'cancelled',
    'completed',
    'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.donation_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.booking_status AS ENUM (
    'requested',
    'offering',
    'accepted',
    'arrived_at_pickup',
    'in_progress',
    'completed',
    'no_rider_available',
    'cancelled_by_user',
    'cancelled_by_rider',
    'cancelled_by_admin',
    'expired'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.offer_status AS ENUM ('pending', 'accepted', 'rejected', 'expired', 'superseded');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.fare_change_status AS ENUM ('pending', 'approved', 'rejected', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.fare_dispute_status AS ENUM ('none', 'flagged', 'under_review', 'resolved');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.blood_group AS ENUM ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.blood_request_urgency AS ENUM ('normal', 'urgent', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.blood_request_status AS ENUM ('open', 'in_progress', 'fulfilled', 'cancelled', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.complaint_status AS ENUM ('open', 'in_review', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.device_platform AS ENUM ('android', 'ios', 'web');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_delivery_status AS ENUM ('pending', 'sent', 'partial', 'failed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.sms_delivery_status AS ENUM ('not_applicable', 'pending', 'sent', 'failed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Identity & Access: public.profiles
-- ----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text UNIQUE,
  phone text UNIQUE,
  avatar_url text,
  role public.user_role NOT NULL DEFAULT 'user',
  account_status public.account_status NOT NULL DEFAULT 'active',
  status_reason text,
  blood_alert_opt_in boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_profiles_role ON public.profiles (role);
CREATE INDEX idx_profiles_account_status ON public.profiles (account_status);
CREATE INDEX idx_profiles_blood_alert_opt_in ON public.profiles (blood_alert_opt_in)
  WHERE account_status = 'active' AND blood_alert_opt_in = true;

CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Reject unauthorized modifications to protected profile columns.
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

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.account_status IS DISTINCT FROM OLD.account_status
     OR NEW.status_reason IS DISTINCT FROM OLD.status_reason
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected profile columns (role, account_status, status_reason) cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_guard_protected_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_protected_columns();

-- Auto-provision profile row whenever a new auth.users record is created.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_email text;
  v_phone text;
  v_full_name text;
  v_avatar_url text;
BEGIN
  v_email := NULLIF(lower(trim(COALESCE(NEW.email, ''))), '');
  v_phone := NULLIF(regexp_replace(trim(COALESCE(NEW.phone, '')), '[\s\-()]', '', 'g'), '');

  IF v_phone IS NOT NULL AND left(v_phone, 1) <> '+' THEN
    v_phone := '+' || v_phone;
  END IF;

  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    ''
  );
  v_avatar_url := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), '');

  INSERT INTO public.profiles (
    id,
    full_name,
    email,
    phone,
    avatar_url,
    role,
    account_status
  )
  VALUES (
    NEW.id,
    v_full_name,
    v_email,
    v_phone,
    v_avatar_url,
    'user',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Immutable Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  reason text,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX idx_audit_logs_actor ON public.audit_logs (actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_audit_logs_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '[FORBIDDEN] audit_logs is immutable and cannot be updated or deleted.'
    USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_audit_logs_immutable();

CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id uuid DEFAULT NULL,
  p_before_state jsonb DEFAULT NULL,
  p_after_state jsonb DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_request_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    before_state,
    after_state,
    reason,
    request_id
  )
  VALUES (
    p_actor_id,
    p_actor_role,
    p_action,
    p_entity_type,
    p_entity_id,
    p_before_state,
    p_after_state,
    p_reason,
    p_request_id
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.write_audit_log(uuid, text, text, text, uuid, jsonb, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_audit_log(uuid, text, text, text, uuid, jsonb, jsonb, text, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Platform Singleton Settings: public.service_settings
-- ----------------------------------------------------------------------------
CREATE TABLE public.service_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  city_name text NOT NULL,
  service_center extensions.geography(Point, 4326) NOT NULL,
  service_radius_meters integer NOT NULL DEFAULT 25000 CHECK (service_radius_meters > 0),
  service_polygon extensions.geography(Polygon, 4326),
  initial_matching_radius_meters integer NOT NULL DEFAULT 5000 CHECK (initial_matching_radius_meters > 0),
  max_matching_radius_meters integer NOT NULL DEFAULT 15000 CHECK (max_matching_radius_meters >= initial_matching_radius_meters),
  offer_batch_size smallint NOT NULL DEFAULT 3 CHECK (offer_batch_size BETWEEN 1 AND 20),
  max_offer_waves smallint NOT NULL DEFAULT 3 CHECK (max_offer_waves BETWEEN 1 AND 10),
  offer_timeout_seconds integer NOT NULL DEFAULT 45 CHECK (offer_timeout_seconds BETWEEN 15 AND 300),
  location_stale_seconds integer NOT NULL DEFAULT 60 CHECK (location_stale_seconds BETWEEN 20 AND 300),
  idle_location_interval_seconds integer NOT NULL DEFAULT 20 CHECK (idle_location_interval_seconds BETWEEN 5 AND 120),
  active_ride_location_interval_seconds integer NOT NULL DEFAULT 10 CHECK (active_ride_location_interval_seconds BETWEEN 3 AND 60),
  emergency_phone text NOT NULL,
  active_razorpay_plan_id text,
  monthly_subscription_amount_paise integer NOT NULL DEFAULT 50000 CHECK (monthly_subscription_amount_paise > 0),
  donation_preset_amounts_paise integer[] NOT NULL DEFAULT ARRAY[50000, 100000, 250000, 500000],
  ngo_80g_registration_number text,
  ngo_pan text CHECK (ngo_pan IS NULL OR ngo_pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
  auto_broadcast_blood_requests boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_service_settings_set_updated_at
  BEFORE UPDATE ON public.service_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
