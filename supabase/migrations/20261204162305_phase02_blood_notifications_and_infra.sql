-- ============================================================================
-- Phase 2, Migration 5: Blood Donation, Enquiries, Notifications & Reliability
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Blood Donors
-- ----------------------------------------------------------------------------
CREATE TABLE public.blood_donors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  full_name text NOT NULL,
  phone text NOT NULL,
  email text,
  blood_group public.blood_group NOT NULL,
  age smallint CHECK (age IS NULL OR (age BETWEEN 18 AND 65)),
  city_area text NOT NULL,
  last_donated_on date,
  is_available boolean NOT NULL DEFAULT true,
  is_verified boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_blood_donors_match
  ON public.blood_donors (blood_group, is_available, city_area);
CREATE INDEX idx_blood_donors_phone
  ON public.blood_donors (phone);
CREATE INDEX idx_blood_donors_user_id
  ON public.blood_donors (user_id);

CREATE TRIGGER trg_blood_donors_set_updated_at
  BEFORE UPDATE ON public.blood_donors
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Blood Requests (with Emergency Broadcast Tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE public.blood_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  requester_name text NOT NULL,
  requester_phone text NOT NULL,
  patient_name text NOT NULL,
  blood_group public.blood_group NOT NULL,
  units_required smallint NOT NULL DEFAULT 1 CHECK (units_required BETWEEN 1 AND 20),
  urgency public.blood_request_urgency NOT NULL DEFAULT 'normal',
  hospital_name text NOT NULL,
  hospital_address text NOT NULL,
  needed_by timestamptz,
  status public.blood_request_status NOT NULL DEFAULT 'open',
  admin_notes text,
  handled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  broadcast_sent_at timestamptz,
  notified_users_count integer NOT NULL DEFAULT 0 CHECK (notified_users_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_blood_requests_status_urgency
  ON public.blood_requests (status, urgency, created_at DESC);
CREATE INDEX idx_blood_requests_blood_group
  ON public.blood_requests (blood_group, status);
CREATE INDEX idx_blood_requests_user_id
  ON public.blood_requests (user_id);

CREATE TRIGGER trg_blood_requests_set_updated_at
  BEFORE UPDATE ON public.blood_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Public Contact Enquiries
-- ----------------------------------------------------------------------------
CREATE TABLE public.contact_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text,
  email text,
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'responded', 'closed')),
  handled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contact_enquiries_contact_method_chk CHECK (phone IS NOT NULL OR email IS NOT NULL)
);

CREATE INDEX idx_contact_enquiries_status_created
  ON public.contact_enquiries (status, created_at DESC);

CREATE TRIGGER trg_contact_enquiries_set_updated_at
  BEFORE UPDATE ON public.contact_enquiries
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. FCM Device Tokens
-- ----------------------------------------------------------------------------
CREATE TABLE public.device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  fcm_token text NOT NULL UNIQUE,
  platform public.device_platform NOT NULL,
  device_id text,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_device_tokens_user_active
  ON public.device_tokens (user_id, is_active);

CREATE TRIGGER trg_device_tokens_set_updated_at
  BEFORE UPDATE ON public.device_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Notifications (FCM + Emergency SMS Tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  fcm_status public.notification_delivery_status NOT NULL DEFAULT 'pending',
  fcm_error text,
  sms_status public.sms_delivery_status NOT NULL DEFAULT 'not_applicable',
  sms_error text,
  sms_provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);
CREATE INDEX idx_notifications_user_unread
  ON public.notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

-- ----------------------------------------------------------------------------
-- 6. Reliability Tables: Webhook Events, Idempotency Keys & Rate Limits
-- ----------------------------------------------------------------------------
CREATE TABLE public.webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'failed')),
  error_message text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

CREATE INDEX idx_webhook_events_status_created
  ON public.webhook_events (status, created_at DESC);

CREATE TABLE public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE CASCADE,
  scope text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status smallint,
  response_body jsonb,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (actor_id, scope, idempotency_key)
);

CREATE INDEX idx_idempotency_keys_expires_at
  ON public.idempotency_keys (expires_at);

CREATE TABLE public.rate_limits (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX idx_rate_limits_window_start
  ON public.rate_limits (window_start);
