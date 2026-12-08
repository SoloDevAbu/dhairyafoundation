-- ============================================================================
-- Phase 2, Migration 3: Rider Subscriptions, Payments & Public Donations (80G)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Rider Subscriptions (Razorpay Subscriptions)
-- ----------------------------------------------------------------------------
CREATE TABLE public.rider_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  razorpay_subscription_id text NOT NULL UNIQUE,
  razorpay_plan_id text NOT NULL,
  razorpay_customer_id text,
  status public.subscription_status NOT NULL DEFAULT 'created',
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  ended_at timestamptz,
  short_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_rider_subscriptions_one_open
  ON public.rider_subscriptions (rider_id)
  WHERE status IN ('created', 'authenticated', 'active', 'pending');

CREATE INDEX idx_rider_subscriptions_rider_created
  ON public.rider_subscriptions (rider_id, created_at DESC);

CREATE TRIGGER trg_rider_subscriptions_set_updated_at
  BEFORE UPDATE ON public.rider_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Subscription Payments
-- ----------------------------------------------------------------------------
CREATE TABLE public.subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.rider_subscriptions (id) ON DELETE RESTRICT,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  razorpay_payment_id text UNIQUE,
  razorpay_invoice_id text,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR',
  status public.payment_status NOT NULL,
  failure_reason text,
  paid_at timestamptz,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_subscription_payments_rider_created
  ON public.subscription_payments (rider_id, created_at DESC);
CREATE INDEX idx_subscription_payments_subscription_created
  ON public.subscription_payments (subscription_id, created_at DESC);

CREATE TRIGGER trg_subscription_payments_set_updated_at
  BEFORE UPDATE ON public.subscription_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Public Monetary Donations & Section 80G Receipts
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.donation_receipt_seq START 1;

CREATE TABLE public.donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  razorpay_order_id text NOT NULL UNIQUE,
  razorpay_payment_id text UNIQUE,
  amount_paise integer NOT NULL CHECK (amount_paise >= 100 AND amount_paise <= 100000000),
  currency text NOT NULL DEFAULT 'INR',
  status public.donation_status NOT NULL DEFAULT 'created',
  requires_80g boolean NOT NULL DEFAULT false,
  donor_name text NOT NULL DEFAULT 'Anonymous Well-Wisher',
  donor_email text,
  donor_phone text,
  donor_pan text CHECK (donor_pan IS NULL OR donor_pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$'),
  donor_address text,
  receipt_number text UNIQUE,
  receipt_issued_at timestamptz,
  captured_at timestamptz,
  failure_reason text,
  notes text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT donations_80g_required_fields_chk CHECK (
    requires_80g = false OR (
      length(trim(donor_name)) >= 2
      AND donor_pan IS NOT NULL
      AND donor_address IS NOT NULL
      AND length(trim(donor_address)) >= 5
      AND (donor_email IS NOT NULL OR donor_phone IS NOT NULL)
    )
  )
);

CREATE INDEX idx_donations_user_created
  ON public.donations (user_id, created_at DESC);
CREATE INDEX idx_donations_status_created
  ON public.donations (status, created_at DESC);
CREATE INDEX idx_donations_requires_80g
  ON public.donations (requires_80g, created_at DESC)
  WHERE status = 'captured';

CREATE TRIGGER trg_donations_set_updated_at
  BEFORE UPDATE ON public.donations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
