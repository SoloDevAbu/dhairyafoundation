-- ============================================================================
-- Phase 6, Migration 2: Atomic Offer Acceptance, Rejection, Expiration & pg_cron
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.accept_booking_offer(p_offer_id)
--    Deadlock-free deterministic lock ordering:
--      bookings (FOR UPDATE) -> riders (FOR UPDATE) -> booking_offers (FOR UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_booking_offer(
  p_offer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_booking_id uuid;
  v_offer_rider_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_offer public.booking_offers%ROWTYPE;
  v_updated_offer public.booking_offers%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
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

  IF p_offer_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Offer ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_caller_rider_id := public.auth_current_rider_id();
  IF v_caller_rider_id IS NULL THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT bo.booking_id, bo.rider_id
  INTO v_booking_id, v_offer_rider_id
  FROM public.booking_offers bo
  WHERE bo.id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking offer not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to respond to this offer.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict global lock acquisition order: bookings -> riders -> booking_offers
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = v_caller_rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Rider profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.booking_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  -- In-transaction re-verification
  IF v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Rider account is not approved for dispatch.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.is_dues_blocked = true
     OR v_rider.unpaid_cash_rides_count >= v_settings.max_unpaid_cash_rides
  THEN
    RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending cash-ride commission dues before accepting rides.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = v_caller_rider_id
      AND b.id <> v_booking_id
      AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  ) THEN
    RAISE EXCEPTION '[RIDER_ALREADY_BUSY] Rider is already assigned to another active booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.rider_locations rl
    WHERE rl.rider_id = v_caller_rider_id
      AND rl.updated_at >= now() - make_interval(secs => v_settings.location_stale_seconds)
  ) THEN
    RAISE EXCEPTION '[RIDER_LOCATION_STALE] Fresh GPS location is required to accept a booking offer.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS NOT NULL
     OR v_booking.status = 'accepted'
     OR v_offer.status = 'superseded'
  THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'offering' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking is not open for offer acceptance (%).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'expired' OR v_offer.expires_at <= now() THEN
    RAISE EXCEPTION '[OFFER_EXPIRED] Booking offer has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Offer is no longer pending (%).', v_offer.status
      USING ERRCODE = 'P0001';
  END IF;

  -- Atomic commit
  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    assigned_rider_id = v_caller_rider_id,
    status = 'accepted',
    dispatch_mode = 'auto'
  WHERE id = v_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  UPDATE public.booking_offers
  SET
    status = 'accepted',
    responded_at = now()
  WHERE id = p_offer_id
  RETURNING * INTO v_updated_offer;

  UPDATE public.booking_offers
  SET
    status = 'superseded',
    responded_at = now()
  WHERE booking_id = v_booking_id
    AND id <> p_offer_id
    AND status = 'pending';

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
    v_booking_id,
    'offer_accepted',
    'offering',
    'accepted',
    v_user_id,
    'rider',
    jsonb_build_object(
      'offer_id', p_offer_id,
      'rider_id', v_caller_rider_id
    )
  );

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'offer', to_jsonb(v_updated_offer)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_booking_offer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_booking_offer(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.reject_booking_offer(p_offer_id, p_reason)
--    Deterministic lock ordering: bookings (FOR UPDATE) -> booking_offers (FOR UPDATE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_booking_offer(
  p_offer_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_booking_id uuid;
  v_offer_rider_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_offer public.booking_offers%ROWTYPE;
  v_updated_offer public.booking_offers%ROWTYPE;
  v_clean_reason text;
  v_escalation jsonb := NULL;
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

  IF p_offer_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Offer ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_caller_rider_id := public.auth_current_rider_id();
  IF v_caller_rider_id IS NULL THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT bo.booking_id, bo.rider_id
  INTO v_booking_id, v_offer_rider_id
  FROM public.booking_offers bo
  WHERE bo.id = p_offer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking offer not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to respond to this offer.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Same deterministic lock order: bookings -> booking_offers
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = v_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_offer
  FROM public.booking_offers
  WHERE id = p_offer_id
  FOR UPDATE;

  IF v_offer.status = 'expired'
     OR (v_offer.status = 'pending' AND v_offer.expires_at <= now())
  THEN
    RAISE EXCEPTION '[OFFER_EXPIRED] Booking offer has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status = 'superseded' OR v_booking.assigned_rider_id IS NOT NULL THEN
    RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] Another rider has already accepted this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_offer.status <> 'pending' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Offer is no longer pending (%).', v_offer.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'offering' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking is not open for offer responses (%).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');

  UPDATE public.booking_offers
  SET
    status = 'rejected',
    responded_at = now(),
    rejection_reason = v_clean_reason
  WHERE id = p_offer_id
  RETURNING * INTO v_updated_offer;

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
    v_booking_id,
    'offer_rejected',
    v_booking.status,
    v_booking.status,
    v_user_id,
    'rider',
    jsonb_build_object(
      'offer_id', p_offer_id,
      'rider_id', v_caller_rider_id,
      'reason', v_clean_reason
    )
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.booking_offers bo
    WHERE bo.booking_id = v_booking_id
      AND bo.status = 'pending'
      AND bo.expires_at > now()
  ) THEN
    v_escalation := public.dispatch_next_booking_wave(v_booking_id);
  END IF;

  RETURN jsonb_build_object(
    'offer', to_jsonb(v_updated_offer),
    'escalation', v_escalation
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_booking_offer(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_booking_offer(uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.process_expired_booking_offers() (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_expired_booking_offers()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_expired_count integer := 0;
  v_processed_count integer := 0;
  v_booking_ids uuid[] := ARRAY[]::uuid[];
  v_booking_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_esc jsonb;
  v_escalations jsonb[] := ARRAY[]::jsonb[];
BEGIN
  WITH expired AS (
    UPDATE public.booking_offers
    SET
      status = 'expired',
      responded_at = now()
    WHERE status = 'pending'
      AND expires_at <= now()
    RETURNING id, booking_id
  )
  SELECT
    count(*)::integer,
    COALESCE(array_agg(DISTINCT booking_id ORDER BY booking_id), ARRAY[]::uuid[])
  INTO v_expired_count, v_booking_ids
  FROM expired;

  FOREACH v_booking_id IN ARRAY v_booking_ids LOOP
    SELECT *
    INTO v_booking
    FROM public.bookings
    WHERE id = v_booking_id
    FOR UPDATE;

    IF FOUND
       AND v_booking.status = 'offering'
       AND v_booking.assigned_rider_id IS NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.booking_offers bo
         WHERE bo.booking_id = v_booking_id
           AND bo.status = 'pending'
           AND bo.expires_at > now()
       )
    THEN
      v_processed_count := v_processed_count + 1;
      v_esc := public.dispatch_next_booking_wave(v_booking_id);
      v_escalations := array_append(
        v_escalations,
        jsonb_build_object(
          'booking_id', v_booking_id,
          'result', v_esc
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_offers_count', v_expired_count,
    'processed_bookings_count', v_processed_count,
    'escalations', to_jsonb(v_escalations)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_expired_booking_offers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_expired_booking_offers() TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Defensive pg_cron Job Registration ('dhairya-expire-booking-offers')
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_pg_cron boolean := false;
  v_job_exists boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_available_extensions
    WHERE name = 'pg_cron'
  ) INTO v_has_pg_cron;

  IF NOT v_has_pg_cron THEN
    RAISE NOTICE 'pg_cron not available in pg_available_extensions; skipping cron job registration.';
    RETURN;
  END IF;

  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not enable pg_cron extension (%): skipping cron job registration.', SQLERRM;
    RETURN;
  END;

  IF to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'cron.job table not accessible; skipping cron job registration.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'dhairya-expire-booking-offers'
  ) INTO v_job_exists;

  IF v_job_exists THEN
    RAISE NOTICE 'pg_cron job dhairya-expire-booking-offers already exists.';
    RETURN;
  END IF;

  BEGIN
    PERFORM cron.schedule(
      'dhairya-expire-booking-offers',
      '30 seconds',
      'SELECT public.process_expired_booking_offers();'
    );
    RAISE NOTICE 'Scheduled pg_cron job dhairya-expire-booking-offers with 30 seconds interval.';
  EXCEPTION WHEN OTHERS THEN
    BEGIN
      PERFORM cron.schedule(
        'dhairya-expire-booking-offers',
        '* * * * *',
        'SELECT public.process_expired_booking_offers();'
      );
      RAISE NOTICE 'Scheduled pg_cron job dhairya-expire-booking-offers with 1-minute fallback cron.';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron scheduling skipped (%).', SQLERRM;
    END;
  END;
END $$;

-- ----------------------------------------------------------------------------
-- 5. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 6 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
