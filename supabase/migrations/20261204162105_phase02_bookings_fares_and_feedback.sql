-- ============================================================================
-- Phase 2, Migration 4: Bookings, Offers, Events, Fare Changes & Feedback
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Ambulance Bookings
-- ----------------------------------------------------------------------------
CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  assigned_rider_id uuid REFERENCES public.riders (id) ON DELETE RESTRICT,
  status public.booking_status NOT NULL DEFAULT 'requested',
  dispatch_mode text NOT NULL DEFAULT 'auto' CHECK (dispatch_mode IN ('auto', 'manual_admin')),
  pickup_location extensions.geography(Point, 4326) NOT NULL,
  pickup_lat double precision NOT NULL CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lng double precision NOT NULL CHECK (pickup_lng BETWEEN -180 AND 180),
  pickup_address text NOT NULL,
  pickup_landmark text,
  destination_location extensions.geography(Point, 4326) NOT NULL,
  destination_lat double precision NOT NULL CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lng double precision NOT NULL CHECK (destination_lng BETWEEN -180 AND 180),
  destination_address text NOT NULL,
  patient_name text,
  patient_phone text,
  emergency_notes text,
  current_wave smallint NOT NULL DEFAULT 0 CHECK (current_wave >= 0),
  agreed_fare_paise integer CHECK (agreed_fare_paise IS NULL OR agreed_fare_paise >= 0),
  rider_reported_fare_paise integer CHECK (rider_reported_fare_paise IS NULL OR rider_reported_fare_paise >= 0),
  user_confirmed_fare_paise integer CHECK (user_confirmed_fare_paise IS NULL OR user_confirmed_fare_paise >= 0),
  fare_mismatch boolean NOT NULL DEFAULT false,
  fare_dispute_status public.fare_dispute_status NOT NULL DEFAULT 'none',
  fare_dispute_notes text,
  fare_dispute_resolved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  fare_dispute_resolved_at timestamptz,
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  cancelled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- A rider can NEVER hold more than one active ride simultaneously.
CREATE UNIQUE INDEX idx_bookings_one_active_per_rider
  ON public.bookings (assigned_rider_id)
  WHERE assigned_rider_id IS NOT NULL
    AND status IN ('accepted', 'arrived_at_pickup', 'in_progress');

-- Prevent duplicate concurrent active bookings by the same user.
CREATE UNIQUE INDEX idx_bookings_one_active_per_user
  ON public.bookings (user_id)
  WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress');

CREATE INDEX idx_bookings_status_created ON public.bookings (status, created_at DESC);
CREATE INDEX idx_bookings_user_created ON public.bookings (user_id, created_at DESC);
CREATE INDEX idx_bookings_rider_created ON public.bookings (assigned_rider_id, created_at DESC);
CREATE INDEX idx_bookings_fare_dispute ON public.bookings (fare_dispute_status) WHERE fare_mismatch = true;

CREATE OR REPLACE FUNCTION public.sync_booking_geographies()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF NEW.pickup_lat IS NOT NULL AND NEW.pickup_lng IS NOT NULL THEN
    NEW.pickup_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.pickup_lng, NEW.pickup_lat),
      4326
    )::extensions.geography;
  END IF;

  IF NEW.destination_lat IS NOT NULL AND NEW.destination_lng IS NOT NULL THEN
    NEW.destination_location := extensions.ST_SetSRID(
      extensions.ST_MakePoint(NEW.destination_lng, NEW.destination_lat),
      4326
    )::extensions.geography;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_sync_geographies
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_booking_geographies();

CREATE TRIGGER trg_bookings_set_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Enforce allowed booking state transitions and populate lifecycle timestamps.
CREATE OR REPLACE FUNCTION public.enforce_booking_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF NEW.status = OLD.status THEN
    IF NEW.status = 'accepted' AND NEW.assigned_rider_id IS DISTINCT FROM OLD.assigned_rider_id THEN
      NEW.accepted_at := now();
    END IF;
    RETURN NEW;
  END IF;

  CASE OLD.status
    WHEN 'requested' THEN
      v_allowed := NEW.status IN ('offering', 'accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin');
    WHEN 'offering' THEN
      v_allowed := NEW.status IN ('accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
    WHEN 'no_rider_available' THEN
      v_allowed := NEW.status IN ('offering', 'accepted', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
    WHEN 'accepted' THEN
      v_allowed := NEW.status IN ('arrived_at_pickup', 'offering', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
    WHEN 'arrived_at_pickup' THEN
      v_allowed := NEW.status IN ('in_progress', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
    WHEN 'in_progress' THEN
      v_allowed := NEW.status IN ('completed', 'cancelled_by_admin');
    ELSE
      -- Terminal states: completed, cancelled_by_user, cancelled_by_rider, cancelled_by_admin, expired
      v_allowed := false;
  END CASE;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition booking status from % to %.', OLD.status, NEW.status
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'accepted' THEN
    NEW.accepted_at := COALESCE(NEW.accepted_at, now());
  ELSIF NEW.status = 'arrived_at_pickup' THEN
    NEW.arrived_at := COALESCE(NEW.arrived_at, now());
  ELSIF NEW.status = 'in_progress' THEN
    NEW.started_at := COALESCE(NEW.started_at, now());
  ELSIF NEW.status = 'completed' THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSIF NEW.status IN ('cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin') THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_enforce_state_machine
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_booking_state_machine();

-- ----------------------------------------------------------------------------
-- 2. Booking Offers
-- ----------------------------------------------------------------------------
CREATE TABLE public.booking_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE CASCADE,
  wave_number smallint NOT NULL DEFAULT 1 CHECK (wave_number >= 1),
  distance_meters double precision NOT NULL CHECK (distance_meters >= 0),
  status public.offer_status NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, rider_id)
);

CREATE INDEX idx_booking_offers_pending_expiry
  ON public.booking_offers (expires_at)
  WHERE status = 'pending';
CREATE INDEX idx_booking_offers_rider_pending
  ON public.booking_offers (rider_id, created_at DESC)
  WHERE status = 'pending';

CREATE TRIGGER trg_booking_offers_set_updated_at
  BEFORE UPDATE ON public.booking_offers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Immutable Booking Events
-- ----------------------------------------------------------------------------
CREATE TABLE public.booking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  event_type text NOT NULL,
  from_status public.booking_status,
  to_status public.booking_status,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('user', 'rider', 'admin', 'system')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_booking_events_booking_created
  ON public.booking_events (booking_id, created_at ASC);

-- Automatically append booking_events on booking status transitions unless skipped by RPC.
CREATE OR REPLACE FUNCTION public.record_booking_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_actor_role text;
BEGIN
  IF COALESCE(current_setting('app.skip_booking_status_event', true), 'off') = 'on' THEN
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status THEN
    v_actor_role := COALESCE(
      NULLIF(current_setting('app.booking_event_actor_role', true), ''),
      CASE
        WHEN NEW.status = 'cancelled_by_user' THEN 'user'
        WHEN NEW.status = 'cancelled_by_rider' THEN 'rider'
        WHEN NEW.status = 'cancelled_by_admin' THEN 'admin'
        ELSE 'system'
      END
    );

    INSERT INTO public.booking_events (
      booking_id,
      event_type,
      from_status,
      to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      NEW.id,
      'status_changed',
      OLD.status,
      NEW.status,
      auth.uid(),
      v_actor_role,
      jsonb_build_object('assigned_rider_id', NEW.assigned_rider_id)
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_record_status_event
  AFTER UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.record_booking_status_event();

-- ----------------------------------------------------------------------------
-- 4. Fare Change Requests
-- ----------------------------------------------------------------------------
CREATE TABLE public.fare_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  requested_by_rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  previous_fare_paise integer CHECK (previous_fare_paise IS NULL OR previous_fare_paise >= 0),
  proposed_fare_paise integer NOT NULL CHECK (proposed_fare_paise >= 0),
  reason text NOT NULL,
  status public.fare_change_status NOT NULL DEFAULT 'pending',
  responded_by_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_fare_change_one_pending_per_booking
  ON public.fare_change_requests (booking_id)
  WHERE status = 'pending';

CREATE INDEX idx_fare_change_requests_booking_created
  ON public.fare_change_requests (booking_id, created_at DESC);

CREATE TRIGGER trg_fare_change_requests_set_updated_at
  BEFORE UPDATE ON public.fare_change_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Ride Feedback & Complaints
-- ----------------------------------------------------------------------------
CREATE TABLE public.ride_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ride_feedback_rider_created
  ON public.ride_feedback (rider_id, created_at DESC);

CREATE TABLE public.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid REFERENCES public.bookings (id) ON DELETE SET NULL,
  reporter_user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  against_rider_id uuid REFERENCES public.riders (id) ON DELETE SET NULL,
  category text NOT NULL CHECK (
    category IN ('overcharging', 'rider_behavior', 'delay', 'safety', 'vehicle_condition', 'other')
  ),
  description text NOT NULL,
  status public.complaint_status NOT NULL DEFAULT 'open',
  resolution_notes text,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_complaints_status_created
  ON public.complaints (status, created_at DESC);
CREATE INDEX idx_complaints_reporter_created
  ON public.complaints (reporter_user_id, created_at DESC);

CREATE TRIGGER trg_complaints_set_updated_at
  BEFORE UPDATE ON public.complaints
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
