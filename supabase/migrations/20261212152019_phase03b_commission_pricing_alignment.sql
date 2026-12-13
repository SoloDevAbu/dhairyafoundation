-- ============================================================================
-- Phase 3b, Migration 1: Forward Alignment for Per-Ride Commission,
-- Cash Dues Cap, Online Ride Payments & Per-KM Pricing (ADR-006)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. New Enums (Idempotent)
-- ----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.ride_payment_method AS ENUM ('cash', 'online');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.commission_ledger_entry_type AS ENUM (
    'cash_ride_commission',
    'online_ride_commission',
    'settlement_payment',
    'admin_adjustment'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.commission_settlement_method AS ENUM (
    'razorpay_online',
    'admin_manual'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Drop Legacy Monthly Subscription Artifacts
-- ----------------------------------------------------------------------------
DROP TABLE IF EXISTS public.subscription_payments;
DROP TABLE IF EXISTS public.rider_subscriptions;

-- ----------------------------------------------------------------------------
-- 3. Update public.riders & guard_rider_protected_columns()
-- ----------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_riders_subscription;

ALTER TABLE public.riders
  DROP COLUMN IF EXISTS subscription_status,
  DROP COLUMN IF EXISTS subscription_valid_until;

DROP TYPE IF EXISTS public.subscription_status;

ALTER TABLE public.riders
  ADD COLUMN IF NOT EXISTS unpaid_cash_rides_count integer NOT NULL DEFAULT 0 CHECK (unpaid_cash_rides_count >= 0),
  ADD COLUMN IF NOT EXISTS commission_due_paise bigint NOT NULL DEFAULT 0 CHECK (commission_due_paise >= 0),
  ADD COLUMN IF NOT EXISTS online_earnings_payable_paise bigint NOT NULL DEFAULT 0 CHECK (online_earnings_payable_paise >= 0),
  ADD COLUMN IF NOT EXISTS is_dues_blocked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_commission_settled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_riders_dues_blocked
  ON public.riders (is_dues_blocked, unpaid_cash_rides_count);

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
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected rider governance and commission columns cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Update public.service_settings & public.public_service_settings View
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.public_service_settings;

ALTER TABLE public.service_settings
  DROP COLUMN IF EXISTS active_razorpay_plan_id,
  DROP COLUMN IF EXISTS monthly_subscription_amount_paise;

ALTER TABLE public.service_settings
  ADD COLUMN IF NOT EXISTS commission_rate_bps integer NOT NULL DEFAULT 200 CHECK (commission_rate_bps BETWEEN 0 AND 5000),
  ADD COLUMN IF NOT EXISTS max_unpaid_cash_rides smallint NOT NULL DEFAULT 5 CHECK (max_unpaid_cash_rides BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS per_km_rate_paise integer NOT NULL DEFAULT 1000 CHECK (per_km_rate_paise >= 0),
  ADD COLUMN IF NOT EXISTS base_fare_paise integer NOT NULL DEFAULT 0 CHECK (base_fare_paise >= 0),
  ADD COLUMN IF NOT EXISTS minimum_fare_paise integer NOT NULL DEFAULT 0 CHECK (minimum_fare_paise >= 0),
  ADD COLUMN IF NOT EXISTS road_distance_multiplier real NOT NULL DEFAULT 1.0 CHECK (road_distance_multiplier BETWEEN 1.0 AND 3.0);

CREATE OR REPLACE VIEW public.public_service_settings
WITH (security_invoker = false)
AS
SELECT
  city_name,
  emergency_phone,
  per_km_rate_paise,
  base_fare_paise,
  minimum_fare_paise,
  road_distance_multiplier,
  donation_preset_amounts_paise,
  ngo_80g_registration_number,
  idle_location_interval_seconds,
  active_ride_location_interval_seconds
FROM public.service_settings
WHERE id = 1;

REVOKE ALL ON public.public_service_settings FROM PUBLIC;
GRANT SELECT ON public.public_service_settings TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Update public.bookings
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_method public.ride_payment_method NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS ride_payment_status public.payment_status,
  ADD COLUMN IF NOT EXISTS estimated_distance_meters integer NOT NULL DEFAULT 0 CHECK (estimated_distance_meters >= 0),
  ADD COLUMN IF NOT EXISTS per_km_rate_paise_snapshot integer NOT NULL DEFAULT 0 CHECK (per_km_rate_paise_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS base_fare_paise_snapshot integer NOT NULL DEFAULT 0 CHECK (base_fare_paise_snapshot >= 0),
  ADD COLUMN IF NOT EXISTS estimated_fare_paise integer NOT NULL DEFAULT 0 CHECK (estimated_fare_paise >= 0),
  ADD COLUMN IF NOT EXISTS commission_rate_bps_snapshot integer NOT NULL DEFAULT 0 CHECK (commission_rate_bps_snapshot BETWEEN 0 AND 5000),
  ADD COLUMN IF NOT EXISTS commission_amount_paise integer NOT NULL DEFAULT 0 CHECK (commission_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS commission_settled boolean NOT NULL DEFAULT false;

-- ----------------------------------------------------------------------------
-- 6. New Commission & Online Ride Payment Tables (with Indexes, Triggers & RLS)
-- ----------------------------------------------------------------------------

-- 6a. ride_payments
CREATE TABLE IF NOT EXISTS public.ride_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  rider_id uuid REFERENCES public.riders (id) ON DELETE RESTRICT,
  razorpay_order_id text NOT NULL UNIQUE,
  razorpay_payment_id text UNIQUE,
  gross_amount_paise integer NOT NULL CHECK (gross_amount_paise > 0),
  commission_rate_bps integer NOT NULL CHECK (commission_rate_bps BETWEEN 0 AND 5000),
  commission_amount_paise integer NOT NULL CHECK (commission_amount_paise >= 0),
  rider_net_amount_paise integer NOT NULL CHECK (rider_net_amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status public.payment_status NOT NULL DEFAULT 'created',
  paid_at timestamptz,
  failure_reason text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ride_payments_amount_split_chk CHECK (
    gross_amount_paise = commission_amount_paise + rider_net_amount_paise
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ride_payments_one_captured_per_booking
  ON public.ride_payments (booking_id)
  WHERE status = 'captured';

CREATE INDEX IF NOT EXISTS idx_ride_payments_booking_created
  ON public.ride_payments (booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ride_payments_user_created
  ON public.ride_payments (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ride_payments_rider_created
  ON public.ride_payments (rider_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_ride_payments_set_updated_at ON public.ride_payments;
CREATE TRIGGER trg_ride_payments_set_updated_at
  BEFORE UPDATE ON public.ride_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.ride_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ride_payments_select_participant_or_admin ON public.ride_payments;
CREATE POLICY ride_payments_select_participant_or_admin
  ON public.ride_payments
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
    OR (rider_id IS NOT NULL AND rider_id = public.auth_current_rider_id())
  );

-- 6b. rider_commission_settlements
CREATE TABLE IF NOT EXISTS public.rider_commission_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  settlement_method public.commission_settlement_method NOT NULL DEFAULT 'razorpay_online',
  razorpay_order_id text UNIQUE,
  razorpay_payment_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  rides_covered_count integer NOT NULL DEFAULT 0 CHECK (rides_covered_count >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status public.payment_status NOT NULL DEFAULT 'created',
  paid_at timestamptz,
  recorded_by_admin_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  failure_reason text,
  notes text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rider_commission_settlements_razorpay_order_chk CHECK (
    settlement_method <> 'razorpay_online' OR razorpay_order_id IS NOT NULL
  ),
  CONSTRAINT rider_commission_settlements_admin_manual_chk CHECK (
    settlement_method <> 'admin_manual' OR recorded_by_admin_id IS NOT NULL
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rider_commission_settlements_one_open_order
  ON public.rider_commission_settlements (rider_id)
  WHERE settlement_method = 'razorpay_online'
    AND status IN ('created', 'authorized');

CREATE INDEX IF NOT EXISTS idx_rider_commission_settlements_rider_created
  ON public.rider_commission_settlements (rider_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_rider_commission_settlements_set_updated_at ON public.rider_commission_settlements;
CREATE TRIGGER trg_rider_commission_settlements_set_updated_at
  BEFORE UPDATE ON public.rider_commission_settlements
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.rider_commission_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rider_commission_settlements_select_own_or_admin ON public.rider_commission_settlements;
CREATE POLICY rider_commission_settlements_select_own_or_admin
  ON public.rider_commission_settlements
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- 6c. rider_commission_ledger (Immutable Append-Only)
CREATE TABLE IF NOT EXISTS public.rider_commission_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  settlement_id uuid REFERENCES public.rider_commission_settlements (id) ON DELETE SET NULL,
  entry_type public.commission_ledger_entry_type NOT NULL,
  commission_delta_paise bigint NOT NULL,
  rider_net_earnings_delta_paise bigint NOT NULL DEFAULT 0,
  unpaid_cash_rides_delta integer NOT NULL DEFAULT 0,
  commission_due_after_paise bigint NOT NULL CHECK (commission_due_after_paise >= 0),
  unpaid_cash_rides_after integer NOT NULL CHECK (unpaid_cash_rides_after >= 0),
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rider_commission_ledger_rider_created
  ON public.rider_commission_ledger (rider_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_commission_ledger_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '[FORBIDDEN] rider_commission_ledger is immutable and cannot be updated or deleted.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_rider_commission_ledger_immutable ON public.rider_commission_ledger;
CREATE TRIGGER trg_rider_commission_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.rider_commission_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_commission_ledger_immutable();

ALTER TABLE public.rider_commission_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rider_commission_ledger_select_own_or_admin ON public.rider_commission_ledger;
CREATE POLICY rider_commission_ledger_select_own_or_admin
  ON public.rider_commission_ledger
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 7. Update Phase 3 Functions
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
    email = NULLIF(v_email, ''),
    phone = NULLIF(v_phone, '')
  WHERE id = NEW.id
    AND (
      email IS DISTINCT FROM NULLIF(v_email, '')
      OR phone IS DISTINCT FROM NULLIF(v_phone, '')
    );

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
-- 8. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 3b RLS completeness verified across all % public tables.', v_table_count;
END $$;
