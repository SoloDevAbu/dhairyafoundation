-- ============================================================================
-- Phase 16, Migration 1 (Task 16.1): Independent Driver Responses,
-- Automatic Eligibility Invalidation & Early Request Closure
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Private Helper: Close Collecting Request When Zero Open Responses Remain
--    Caller must already hold `FOR UPDATE` on `public.ambulance_requests`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.close_request_if_no_responses_remain(
  p_request_id uuid,
  p_actor_id uuid DEFAULT NULL,
  p_actor_role text DEFAULT 'system',
  p_reason text DEFAULT NULL,
  p_now timestamptz DEFAULT now()
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_req public.ambulance_requests%ROWTYPE;
  v_remaining_count integer := 0;
BEGIN
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'collecting' THEN
    RETURN false;
  END IF;

  SELECT count(*)::integer
  INTO v_remaining_count
  FROM public.driver_responses dr
  WHERE dr.request_id = p_request_id
    AND dr.status IN ('pending', 'accepted');

  IF v_remaining_count > 0 THEN
    RETURN false;
  END IF;

  UPDATE public.ambulance_requests
  SET status = 'no_drivers_available'
  WHERE id = p_request_id;

  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'request_closed_no_drivers_available')
  WHERE request_id = p_request_id
    AND type IN ('v2_ambulance_request', 'v2_response_accepted')
    AND delivery_state IN ('pending', 'retry_scheduled');

  INSERT INTO public.booking_events (
    request_id,
    event_type,
    request_from_status,
    request_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_request_id,
    'request_no_drivers_available',
    'collecting',
    'no_drivers_available',
    p_actor_id,
    COALESCE(NULLIF(p_actor_role, ''), 'system'),
    jsonb_build_object(
      'reason', COALESCE(NULLIF(p_reason, ''), 'no_open_responses_remain'),
      'closed_at', p_now
    )
  );

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    data,
    fcm_status,
    sms_status,
    request_id,
    recipient_id,
    channel,
    schedule_revision,
    reminder_offset_minutes,
    due_at,
    delivery_state
  )
  VALUES (
    v_req.user_id,
    'v2_request_no_drivers_available',
    'No Drivers Available',
    'All invited drivers declined or became unavailable for your ambulance request. Please retry or call the helpline.',
    jsonb_build_object(
      'type', 'v2_request_no_drivers_available',
      'request_id', v_req.id
    ),
    'pending',
    'not_applicable',
    v_req.id,
    NULL,
    'fcm',
    0,
    -1,
    p_now,
    'pending'
  )
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.close_request_if_no_responses_remain(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.close_request_if_no_responses_remain(uuid, uuid, text, text, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Private Helper: Invalidate Open Invitations & Withdraw Accepted Responses
--    when a driver loses V2 eligibility or primary-vehicle consistency.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.invalidate_driver_open_responses(
  p_rider_id uuid,
  p_reason text DEFAULT 'driver_eligibility_revoked',
  p_actor_id uuid DEFAULT NULL,
  p_actor_role text DEFAULT 'system'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_candidate record;
  v_req public.ambulance_requests%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_primary_amb_id uuid;
  v_is_still_eligible boolean;
  v_expired_resp_count integer := 0;
  v_invalidated_count integer := 0;
  v_from_status public.v2_response_status;
  v_to_status public.v2_response_status;
  v_event_type text;
BEGIN
  IF p_rider_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Fast exit when driver has no open responses on any collecting request.
  IF NOT EXISTS (
    SELECT 1
    FROM public.driver_responses dr
    JOIN public.ambulance_requests ar ON ar.id = dr.request_id
    WHERE dr.rider_id = p_rider_id
      AND dr.status IN ('pending', 'accepted')
      AND ar.status = 'collecting'
  ) THEN
    RETURN 0;
  END IF;

  SELECT a.id
  INTO v_primary_amb_id
  FROM public.ambulances a
  WHERE a.rider_id = p_rider_id
    AND a.is_primary = true
    AND a.review_status = 'approved'
  LIMIT 1;

  FOR v_candidate IN
    SELECT ar.id AS request_id, dr.id AS response_id
    FROM public.driver_responses dr
    JOIN public.ambulance_requests ar ON ar.id = dr.request_id
    WHERE dr.rider_id = p_rider_id
      AND dr.status IN ('pending', 'accepted')
      AND ar.status = 'collecting'
    ORDER BY ar.id ASC, dr.id ASC
  LOOP
    SELECT *
    INTO v_req
    FROM public.ambulance_requests ar
    WHERE ar.id = v_candidate.request_id
    FOR UPDATE;

    IF NOT FOUND OR v_req.status <> 'collecting' THEN
      CONTINUE;
    END IF;

    -- Synchronous expiry takes precedence at or past deadline.
    IF v_req.expires_at <= v_now THEN
      UPDATE public.ambulance_requests
      SET status = 'expired'
      WHERE id = v_req.id;

      UPDATE public.driver_responses
      SET status = 'expired'
      WHERE request_id = v_req.id
        AND status IN ('pending', 'accepted');
      GET DIAGNOSTICS v_expired_resp_count = ROW_COUNT;

      UPDATE public.notifications
      SET
        delivery_state = 'superseded',
        fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END
      WHERE request_id = v_req.id
        AND delivery_state IN ('pending', 'retry_scheduled');

      INSERT INTO public.booking_events (
        request_id,
        event_type,
        request_from_status,
        request_to_status,
        actor_id,
        actor_role,
        metadata
      )
      VALUES (
        v_req.id,
        'request_expired',
        'collecting',
        'expired',
        NULL,
        'system',
        jsonb_build_object(
          'expired_at', v_now,
          'deadline_at', v_req.expires_at,
          'expired_responses_count', v_expired_resp_count,
          'reason', 'synchronous_deadline_on_invalidation'
        )
      );

      CONTINUE;
    END IF;

    SELECT *
    INTO v_resp
    FROM public.driver_responses dr
    WHERE dr.id = v_candidate.response_id
    FOR UPDATE;

    IF NOT FOUND OR v_resp.status NOT IN ('pending', 'accepted') THEN
      CONTINUE;
    END IF;

    v_is_still_eligible := (
      v_primary_amb_id IS NOT NULL
      AND v_resp.ambulance_id = v_primary_amb_id
      AND public.is_driver_v2_slot_eligible(p_rider_id, v_req.distance_metres, v_now)
    );

    IF v_is_still_eligible THEN
      CONTINUE;
    END IF;

    v_from_status := v_resp.status;
    IF v_from_status = 'pending' THEN
      v_to_status := 'expired';
      v_event_type := 'response_expired';
    ELSE
      v_to_status := 'withdrawn';
      v_event_type := 'response_withdrawn';
    END IF;

    UPDATE public.driver_responses
    SET
      status = v_to_status,
      responded_at = COALESCE(responded_at, v_now)
    WHERE id = v_resp.id;

    UPDATE public.notifications
    SET
      delivery_state = 'superseded',
      fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
      fcm_error = COALESCE(fcm_error, p_reason)
    WHERE recipient_id = v_resp.recipient_id
      AND type IN ('v2_ambulance_request', 'v2_response_accepted')
      AND delivery_state IN ('pending', 'retry_scheduled');

    INSERT INTO public.booking_events (
      request_id,
      response_id,
      event_type,
      response_from_status,
      response_to_status,
      actor_id,
      actor_role,
      metadata
    )
    VALUES (
      v_req.id,
      v_resp.id,
      v_event_type,
      v_from_status,
      v_to_status,
      p_actor_id,
      COALESCE(NULLIF(p_actor_role, ''), 'system'),
      jsonb_build_object(
        'rider_id', p_rider_id,
        'reason', COALESCE(NULLIF(p_reason, ''), 'driver_eligibility_revoked')
      )
    );

    -- Touch parent updated_at so owner Realtime subscriptions observe card removal.
    UPDATE public.ambulance_requests
    SET updated_at = v_now
    WHERE id = v_req.id;

    PERFORM private.close_request_if_no_responses_remain(
      v_req.id,
      p_actor_id,
      COALESCE(NULLIF(p_actor_role, ''), 'system'),
      COALESCE(NULLIF(p_reason, ''), 'driver_eligibility_revoked'),
      v_now
    );

    v_invalidated_count := v_invalidated_count + 1;
  END LOOP;

  RETURN v_invalidated_count;
END;
$$;

REVOKE ALL ON FUNCTION private.invalidate_driver_open_responses(uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.invalidate_driver_open_responses(uuid, text, uuid, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Automatic Eligibility-Revocation Triggers
--    Keeps open invitations & accepted responses synchronized with driver,
--    account, document, display-media, vehicle, city, and schedule changes.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.resolve_trigger_actor_role(p_rider_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN 'system';
  END IF;
  IF public.auth_is_admin() THEN
    RETURN 'admin';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.riders r
    WHERE r.id = p_rider_id
      AND r.user_id = v_uid
  ) THEN
    RETURN 'rider';
  END IF;
  RETURN 'system';
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_invalidate_responses_on_rider_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_reason text := 'driver_eligibility_revoked';
BEGIN
  IF NEW.approval_status IS NOT DISTINCT FROM OLD.approval_status
     AND NEW.requests_enabled IS NOT DISTINCT FROM OLD.requests_enabled
     AND NEW.is_dues_blocked IS NOT DISTINCT FROM OLD.is_dues_blocked
     AND NEW.unpaid_cash_rides_count IS NOT DISTINCT FROM OLD.unpaid_cash_rides_count
     AND NEW.approved_portrait_id IS NOT DISTINCT FROM OLD.approved_portrait_id
     AND NEW.schedule_revision IS NOT DISTINCT FROM OLD.schedule_revision
  THEN
    RETURN NEW;
  END IF;

  IF NEW.requests_enabled = false AND OLD.requests_enabled = true THEN
    v_reason := 'requests_disabled';
  ELSIF NEW.approval_status <> 'approved' THEN
    v_reason := 'driver_status_' || NEW.approval_status::text;
  ELSIF NEW.is_dues_blocked = true THEN
    v_reason := 'commission_dues_limit_reached';
  ELSIF NEW.approved_portrait_id IS NULL THEN
    v_reason := 'portrait_ineligible';
  ELSIF NEW.schedule_revision IS DISTINCT FROM OLD.schedule_revision THEN
    v_reason := 'schedule_unavailable';
  END IF;

  PERFORM private.invalidate_driver_open_responses(
    NEW.id,
    v_reason,
    auth.uid(),
    private.resolve_trigger_actor_role(NEW.id)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_riders_invalidate_v2_responses ON public.riders;
CREATE TRIGGER trg_riders_invalidate_v2_responses
  AFTER UPDATE ON public.riders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_rider_change();

CREATE OR REPLACE FUNCTION public.trg_invalidate_responses_on_profile_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_rider_id uuid;
BEGIN
  IF NEW.account_status = 'active' OR OLD.account_status <> 'active' THEN
    RETURN NEW;
  END IF;

  SELECT r.id INTO v_rider_id FROM public.riders r WHERE r.user_id = NEW.id;
  IF v_rider_id IS NOT NULL THEN
    PERFORM private.invalidate_driver_open_responses(
      v_rider_id,
      'account_' || NEW.account_status::text,
      auth.uid(),
      private.resolve_trigger_actor_role(v_rider_id)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_invalidate_v2_responses ON public.profiles;
CREATE TRIGGER trg_profiles_invalidate_v2_responses
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_profile_change();

CREATE OR REPLACE FUNCTION public.trg_invalidate_responses_on_ambulance_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
BEGIN
  IF NEW.review_status IS NOT DISTINCT FROM OLD.review_status
     AND NEW.is_primary IS NOT DISTINCT FROM OLD.is_primary
  THEN
    RETURN NEW;
  END IF;

  PERFORM private.invalidate_driver_open_responses(
    NEW.rider_id,
    'ambulance_review_or_primary_changed',
    auth.uid(),
    private.resolve_trigger_actor_role(NEW.rider_id)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ambulances_invalidate_v2_responses ON public.ambulances;
CREATE TRIGGER trg_ambulances_invalidate_v2_responses
  AFTER UPDATE ON public.ambulances
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_ambulance_change();

CREATE OR REPLACE FUNCTION public.trg_invalidate_responses_on_doc_or_asset_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'rider_documents' THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       AND NEW.verification_status <> 'verified'
    THEN
      PERFORM private.invalidate_driver_open_responses(
        NEW.rider_id,
        'kyc_document_unverified',
        auth.uid(),
        private.resolve_trigger_actor_role(NEW.rider_id)
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'driver_portraits' THEN
    IF (NEW.review_status IS DISTINCT FROM OLD.review_status AND NEW.review_status <> 'approved')
       OR (NEW.is_current = false AND OLD.is_current = true)
    THEN
      PERFORM private.invalidate_driver_open_responses(
        NEW.rider_id,
        'driver_portrait_revoked',
        auth.uid(),
        private.resolve_trigger_actor_role(NEW.rider_id)
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'ambulance_photos' THEN
    IF (NEW.review_status IS DISTINCT FROM OLD.review_status AND NEW.review_status <> 'approved')
       OR (NEW.is_current = false AND OLD.is_current = true)
    THEN
      PERFORM private.invalidate_driver_open_responses(
        NEW.rider_id,
        'ambulance_photo_revoked',
        auth.uid(),
        private.resolve_trigger_actor_role(NEW.rider_id)
      );
    END IF;
  ELSIF TG_TABLE_NAME = 'driver_service_locations' THEN
    IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
    THEN
      PERFORM private.invalidate_driver_open_responses(
        NEW.rider_id,
        'service_city_membership_changed',
        auth.uid(),
        private.resolve_trigger_actor_role(NEW.rider_id)
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rider_documents_invalidate_v2_responses ON public.rider_documents;
CREATE TRIGGER trg_rider_documents_invalidate_v2_responses
  AFTER UPDATE ON public.rider_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_doc_or_asset_change();

DROP TRIGGER IF EXISTS trg_driver_portraits_invalidate_v2_responses ON public.driver_portraits;
CREATE TRIGGER trg_driver_portraits_invalidate_v2_responses
  AFTER UPDATE ON public.driver_portraits
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_doc_or_asset_change();

DROP TRIGGER IF EXISTS trg_ambulance_photos_invalidate_v2_responses ON public.ambulance_photos;
CREATE TRIGGER trg_ambulance_photos_invalidate_v2_responses
  AFTER UPDATE ON public.ambulance_photos
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_doc_or_asset_change();

DROP TRIGGER IF EXISTS trg_driver_service_locations_invalidate_v2_responses ON public.driver_service_locations;
CREATE TRIGGER trg_driver_service_locations_invalidate_v2_responses
  AFTER UPDATE ON public.driver_service_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_doc_or_asset_change();

CREATE OR REPLACE FUNCTION public.trg_invalidate_responses_on_city_deactivated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_rider_rec record;
BEGIN
  IF NEW.is_active = false AND OLD.is_active = true THEN
    FOR v_rider_rec IN
      SELECT DISTINCT dsl.rider_id
      FROM public.driver_service_locations dsl
      JOIN public.driver_responses dr ON dr.rider_id = dsl.rider_id
      JOIN public.ambulance_requests ar ON ar.id = dr.request_id
      WHERE dsl.city_id = NEW.id
        AND dr.status IN ('pending', 'accepted')
        AND ar.status = 'collecting'
      ORDER BY dsl.rider_id ASC
    LOOP
      PERFORM private.invalidate_driver_open_responses(
        v_rider_rec.rider_id,
        'service_city_deactivated',
        auth.uid(),
        'admin'
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_service_cities_invalidate_v2_responses ON public.service_cities;
CREATE TRIGGER trg_service_cities_invalidate_v2_responses
  AFTER UPDATE ON public.service_cities
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_invalidate_responses_on_city_deactivated();

-- ----------------------------------------------------------------------------
-- 4. RPC: public.accept_request(p_recipient_id, p_expected_rate_paise_per_km, p_idempotency_key)
--    Deterministic lock order:
--      ambulance_requests -> request_recipients -> driver_responses -> riders -> ambulances
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_request(
  p_recipient_id uuid,
  p_expected_rate_paise_per_km integer,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_lookup record;
  v_request_hash text;
  v_idem_row record;
  v_req public.ambulance_requests%ROWTYPE;
  v_rec public.request_recipients%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_updated_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_amb public.ambulances%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_estimated_fare_paise integer;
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

  IF p_recipient_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Recipient ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_expected_rate_paise_per_km IS NULL
     OR p_expected_rate_paise_per_km <= 0
     OR p_expected_rate_paise_per_km > 10000000
  THEN
    RAISE EXCEPTION '[INVALID_RATE] Expected driver rate must be a positive integer between 1 and 10000000 paise/km.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT rr.request_id, rr.rider_id, rr.ambulance_id, r.user_id AS rider_user_id
  INTO v_lookup
  FROM public.request_recipients rr
  JOIN public.riders r ON r.id = rr.rider_id
  WHERE rr.id = p_recipient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Request invitation not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_lookup.rider_user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to respond to this invitation.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Deterministic lock order: request -> recipient -> response -> rider -> ambulance
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_lookup.request_id
  FOR UPDATE;

  SELECT *
  INTO v_rec
  FROM public.request_recipients rr
  WHERE rr.id = p_recipient_id
  FOR UPDATE;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.recipient_id = p_recipient_id
  FOR UPDATE;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_lookup.rider_id
  FOR UPDATE;

  SELECT *
  INTO v_amb
  FROM public.ambulances a
  WHERE a.id = v_lookup.ambulance_id
  FOR UPDATE;

  IF NOT FOUND OR v_resp.id IS NULL OR v_req.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Request invitation or response record not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'recipient_id', p_recipient_id,
            'expected_rate_paise_per_km', p_expected_rate_paise_per_km
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'accept_request'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'accept_request'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different accept_request payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  -- Enforce deadline and open state before transitioning.
  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request deadline has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('no_drivers_available', 'confirmed', 'cancelled') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request in status % is not collecting responses.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.status <> 'pending' THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Response is already % and cannot be accepted.', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings s
  WHERE s.id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.is_dues_blocked = true
     OR v_rider.unpaid_cash_rides_count >= v_settings.max_unpaid_cash_rides
  THEN
    RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending cash-ride commission dues before accepting requests.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_amb.rider_id <> v_rider.id
     OR v_amb.is_primary <> true
     OR v_amb.review_status <> 'approved'
  THEN
    RAISE EXCEPTION '[DRIVER_INELIGIBLE] Invited ambulance is no longer your approved primary ambulance.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_driver_v2_profile_eligible(v_rider.id, true)
     OR NOT public.is_driver_v2_slot_eligible(v_rider.id, v_req.distance_metres, v_now)
  THEN
    RAISE EXCEPTION '[DRIVER_INELIGIBLE] Driver is no longer eligible or has no available slot for this route.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Check preview rate against current committed rate before freezing quote.
  IF v_rider.rate_paise_per_km IS DISTINCT FROM p_expected_rate_paise_per_km THEN
    RAISE EXCEPTION '[RATE_CHANGED] Your per-km rate changed from % to % paise/km. Please refresh the preview and accept again.',
      p_expected_rate_paise_per_km,
      v_rider.rate_paise_per_km
      USING ERRCODE = 'P0001';
  END IF;

  v_estimated_fare_paise := round((v_req.distance_metres::numeric * v_rider.rate_paise_per_km::numeric) / 1000.0)::integer;

  UPDATE public.driver_responses
  SET
    status = 'accepted',
    responded_at = v_now,
    rate_paise_per_km = v_rider.rate_paise_per_km,
    estimated_fare_paise = v_estimated_fare_paise
  WHERE id = v_resp.id
  RETURNING * INTO v_updated_resp;

  -- Touch parent updated_at so owner Realtime subscription sees change immediately while keeping status = 'collecting'.
  UPDATE public.ambulance_requests
  SET updated_at = v_now
  WHERE id = v_req.id;

  -- Supersede the driver's own invitation push intent if it has not been sent yet.
  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'driver_already_responded')
  WHERE recipient_id = p_recipient_id
    AND type = 'v2_ambulance_request'
    AND delivery_state IN ('pending', 'retry_scheduled');

  INSERT INTO public.booking_events (
    request_id,
    response_id,
    event_type,
    response_from_status,
    response_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_req.id,
    v_updated_resp.id,
    'response_accepted',
    'pending',
    'accepted',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_rider.id,
      'ambulance_id', v_amb.id,
      'rate_paise_per_km', v_updated_resp.rate_paise_per_km,
      'estimated_fare_paise', v_updated_resp.estimated_fare_paise,
      'distance_metres', v_req.distance_metres
    )
  );

  -- Enqueue durable owner notification intent without revealing contact or private fields.
  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    data,
    fcm_status,
    sms_status,
    request_id,
    recipient_id,
    channel,
    schedule_revision,
    reminder_offset_minutes,
    due_at,
    delivery_state
  )
  VALUES (
    v_req.user_id,
    'v2_response_accepted',
    'Driver Responded',
    'An ambulance driver has accepted your request. Tap to compare options.',
    jsonb_build_object(
      'type', 'v2_response_accepted',
      'request_id', v_req.id,
      'response_id', v_updated_resp.id
    ),
    'pending',
    'not_applicable',
    v_req.id,
    v_rec.id,
    'fcm',
    0,
    -1,
    v_now,
    'pending'
  )
  ON CONFLICT DO NOTHING;

  v_result := jsonb_build_object(
    'response', jsonb_build_object(
      'contract_version', 'v2',
      'id', v_updated_resp.id,
      'recipient_id', v_updated_resp.recipient_id,
      'request_id', v_updated_resp.request_id,
      'rider_id', v_updated_resp.rider_id,
      'ambulance_id', v_updated_resp.ambulance_id,
      'status', v_updated_resp.status,
      'frozen_rate_paise_per_km', v_updated_resp.rate_paise_per_km,
      'estimated_fare_paise', v_updated_resp.estimated_fare_paise,
      'responded_at', v_updated_resp.responded_at,
      'expires_at', v_req.expires_at,
      'created_at', v_updated_resp.created_at,
      'updated_at', v_updated_resp.updated_at
    ),
    'request_status', v_req.status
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
      'accept_request',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_request(uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_request(uuid, integer, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.reject_request(p_recipient_id, p_reason, p_idempotency_key)
--    Deterministic lock order:
--      ambulance_requests -> request_recipients -> driver_responses -> riders
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_request(
  p_recipient_id uuid,
  p_reason text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_clean_reason text;
  v_lookup record;
  v_request_hash text;
  v_idem_row record;
  v_req public.ambulance_requests%ROWTYPE;
  v_rec public.request_recipients%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_updated_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_closed boolean := false;
  v_final_req_status public.v2_request_status;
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

  IF p_recipient_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Recipient ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rejection reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT rr.request_id, rr.rider_id, r.user_id AS rider_user_id
  INTO v_lookup
  FROM public.request_recipients rr
  JOIN public.riders r ON r.id = rr.rider_id
  WHERE rr.id = p_recipient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Request invitation not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_lookup.rider_user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to reject this invitation.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Deterministic lock order: request -> recipient -> response -> rider
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_lookup.request_id
  FOR UPDATE;

  SELECT *
  INTO v_rec
  FROM public.request_recipients rr
  WHERE rr.id = p_recipient_id
  FOR UPDATE;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.recipient_id = p_recipient_id
  FOR UPDATE;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_lookup.rider_id
  FOR UPDATE;

  IF NOT FOUND OR v_resp.id IS NULL OR v_req.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Request invitation or response record not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'recipient_id', p_recipient_id,
            'reason', v_clean_reason
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'reject_request'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'reject_request'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different reject_request payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request deadline has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('no_drivers_available', 'confirmed', 'cancelled') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request in status % cannot be rejected.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.status <> 'pending' THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Response is already % and cannot be rejected.', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.driver_responses
  SET
    status = 'rejected',
    responded_at = v_now
  WHERE id = v_resp.id
  RETURNING * INTO v_updated_resp;

  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'driver_rejected')
  WHERE recipient_id = p_recipient_id
    AND type = 'v2_ambulance_request'
    AND delivery_state IN ('pending', 'retry_scheduled');

  INSERT INTO public.booking_events (
    request_id,
    response_id,
    event_type,
    response_from_status,
    response_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_req.id,
    v_updated_resp.id,
    'response_rejected',
    'pending',
    'rejected',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_rider.id,
      'reason', v_clean_reason
    )
  );

  UPDATE public.ambulance_requests
  SET updated_at = v_now
  WHERE id = v_req.id;

  v_closed := private.close_request_if_no_responses_remain(
    v_req.id,
    v_user_id,
    'rider',
    COALESCE(v_clean_reason, 'all_drivers_declined'),
    v_now
  );

  v_final_req_status := CASE
    WHEN v_closed THEN 'no_drivers_available'::public.v2_request_status
    ELSE v_req.status
  END;

  v_result := jsonb_build_object(
    'response', jsonb_build_object(
      'contract_version', 'v2',
      'id', v_updated_resp.id,
      'recipient_id', v_updated_resp.recipient_id,
      'request_id', v_updated_resp.request_id,
      'rider_id', v_updated_resp.rider_id,
      'ambulance_id', v_updated_resp.ambulance_id,
      'status', v_updated_resp.status,
      'frozen_rate_paise_per_km', v_updated_resp.rate_paise_per_km,
      'estimated_fare_paise', v_updated_resp.estimated_fare_paise,
      'responded_at', v_updated_resp.responded_at,
      'expires_at', v_req.expires_at,
      'created_at', v_updated_resp.created_at,
      'updated_at', v_updated_resp.updated_at
    ),
    'request_status', v_final_req_status,
    'closed_no_drivers_available', v_closed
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
      'reject_request',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_request(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_request(uuid, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.withdraw_response(p_response_id, p_reason, p_idempotency_key)
--    Deterministic lock order:
--      ambulance_requests -> request_recipients -> driver_responses -> riders
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.withdraw_response(
  p_response_id uuid,
  p_reason text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_clean_reason text;
  v_lookup record;
  v_request_hash text;
  v_idem_row record;
  v_req public.ambulance_requests%ROWTYPE;
  v_rec public.request_recipients%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_updated_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_closed boolean := false;
  v_final_req_status public.v2_request_status;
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

  IF p_response_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Response ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Withdrawal reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT dr.request_id, dr.recipient_id, dr.rider_id, r.user_id AS rider_user_id
  INTO v_lookup
  FROM public.driver_responses dr
  JOIN public.riders r ON r.id = dr.rider_id
  WHERE dr.id = p_response_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver response not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_lookup.rider_user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to withdraw this response.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Deterministic lock order: request -> recipient -> response -> rider
  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_lookup.request_id
  FOR UPDATE;

  SELECT *
  INTO v_rec
  FROM public.request_recipients rr
  WHERE rr.id = v_lookup.recipient_id
  FOR UPDATE;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = p_response_id
  FOR UPDATE;

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.id = v_lookup.rider_id
  FOR UPDATE;

  IF NOT FOUND OR v_resp.id IS NULL OR v_req.id IS NULL THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver response or parent request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'response_id', p_response_id,
            'reason', v_clean_reason
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'withdraw_response'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'withdraw_response'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different withdraw_response payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request deadline has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('no_drivers_available', 'confirmed', 'cancelled') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request in status % does not allow withdrawal.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.status <> 'accepted' THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Only an accepted response can be withdrawn (current status: %).', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.driver_responses
  SET
    status = 'withdrawn',
    responded_at = v_now
  WHERE id = v_resp.id
  RETURNING * INTO v_updated_resp;

  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'driver_withdrew_response')
  WHERE recipient_id = v_resp.recipient_id
    AND type = 'v2_response_accepted'
    AND delivery_state IN ('pending', 'retry_scheduled');

  INSERT INTO public.booking_events (
    request_id,
    response_id,
    event_type,
    response_from_status,
    response_to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    v_req.id,
    v_updated_resp.id,
    'response_withdrawn',
    'accepted',
    'withdrawn',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_rider.id,
      'reason', v_clean_reason
    )
  );

  UPDATE public.ambulance_requests
  SET updated_at = v_now
  WHERE id = v_req.id;

  v_closed := private.close_request_if_no_responses_remain(
    v_req.id,
    v_user_id,
    'rider',
    COALESCE(v_clean_reason, 'driver_withdrew_last_response'),
    v_now
  );

  v_final_req_status := CASE
    WHEN v_closed THEN 'no_drivers_available'::public.v2_request_status
    ELSE v_req.status
  END;

  v_result := jsonb_build_object(
    'response', jsonb_build_object(
      'contract_version', 'v2',
      'id', v_updated_resp.id,
      'recipient_id', v_updated_resp.recipient_id,
      'request_id', v_updated_resp.request_id,
      'rider_id', v_updated_resp.rider_id,
      'ambulance_id', v_updated_resp.ambulance_id,
      'status', v_updated_resp.status,
      'frozen_rate_paise_per_km', v_updated_resp.rate_paise_per_km,
      'estimated_fare_paise', v_updated_resp.estimated_fare_paise,
      'responded_at', v_updated_resp.responded_at,
      'expires_at', v_req.expires_at,
      'created_at', v_updated_resp.created_at,
      'updated_at', v_updated_resp.updated_at
    ),
    'request_status', v_final_req_status,
    'closed_no_drivers_available', v_closed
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
      'withdraw_response',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_response(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_response(uuid, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. Update `claim_due_notification_intents` to Recheck Phase 16 Intent Validity
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_due_notification_intents(
  p_batch_size integer DEFAULT 50,
  p_request_id uuid DEFAULT NULL,
  p_notification_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_items jsonb := '[]'::jsonb;
  v_claimed record;
  v_is_valid boolean;
  v_invalid_reason text;
  v_req public.ambulance_requests%ROWTYPE;
  v_resp public.driver_responses%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_tokens text[];
BEGIN
  IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_batch_size must be an integer between 1 and 100.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_claimed IN
    WITH candidates AS (
      SELECT n.id
      FROM public.notifications n
      WHERE (n.request_id IS NOT NULL OR n.booking_id IS NOT NULL)
        AND n.channel = 'fcm'
        AND (
          (n.delivery_state = 'pending' AND n.due_at <= v_now)
          OR (
            n.delivery_state = 'retry_scheduled'
            AND COALESCE(n.next_retry_at, n.due_at) <= v_now
          )
          OR (
            n.delivery_state = 'processing'
            AND n.last_attempted_at IS NOT NULL
            AND n.last_attempted_at <= v_now - interval '2 minutes'
          )
        )
        AND (p_request_id IS NULL OR n.request_id = p_request_id)
        AND (p_notification_ids IS NULL OR n.id = ANY (p_notification_ids))
      ORDER BY COALESCE(n.next_retry_at, n.due_at) ASC, n.created_at ASC, n.id ASC
      LIMIT p_batch_size
      FOR UPDATE SKIP LOCKED
    )
    UPDATE public.notifications n
    SET
      delivery_state = 'processing',
      last_attempted_at = v_now
    FROM candidates c
    WHERE n.id = c.id
    RETURNING n.*
  LOOP
    v_is_valid := true;
    v_invalid_reason := NULL;

    IF v_claimed.type = 'v2_ambulance_request' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_found';
      ELSIF v_req.status <> 'collecting' THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_collecting:' || v_req.status::text;
      ELSIF v_req.expires_at <= v_now THEN
        v_is_valid := false;
        v_invalid_reason := 'request_expired';
      END IF;

      IF v_is_valid AND v_claimed.recipient_id IS NOT NULL THEN
        SELECT *
        INTO v_resp
        FROM public.driver_responses dr
        WHERE dr.recipient_id = v_claimed.recipient_id;

        IF NOT FOUND OR v_resp.status <> 'pending' THEN
          v_is_valid := false;
          v_invalid_reason := 'response_not_pending';
        ELSE
          SELECT *
          INTO v_rider
          FROM public.riders r
          WHERE r.id = v_resp.rider_id;

          SELECT *
          INTO v_profile
          FROM public.profiles p
          WHERE p.id = v_claimed.user_id;

          IF NOT FOUND
             OR v_profile.account_status <> 'active'
             OR v_rider.approval_status <> 'approved'
             OR v_rider.requests_enabled = false
             OR v_rider.is_dues_blocked = true
          THEN
            v_is_valid := false;
            v_invalid_reason := 'driver_no_longer_eligible';
          END IF;
        END IF;
      END IF;
    ELSIF v_claimed.type = 'v2_response_accepted' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND OR v_req.status <> 'collecting' OR v_req.expires_at <= v_now THEN
        v_is_valid := false;
        v_invalid_reason := 'request_no_longer_collecting';
      ELSIF v_claimed.recipient_id IS NOT NULL THEN
        SELECT *
        INTO v_resp
        FROM public.driver_responses dr
        WHERE dr.recipient_id = v_claimed.recipient_id;

        IF NOT FOUND OR v_resp.status <> 'accepted' THEN
          v_is_valid := false;
          v_invalid_reason := 'response_no_longer_accepted';
        END IF;
      END IF;
    ELSIF v_claimed.type = 'v2_request_no_drivers_available' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND OR v_req.status <> 'no_drivers_available' THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_no_drivers_available';
      END IF;
    END IF;

    IF v_is_valid THEN
      SELECT COALESCE(
        array_agg(dt.fcm_token ORDER BY dt.last_seen_at DESC, dt.id ASC),
        ARRAY[]::text[]
      )
      INTO v_tokens
      FROM public.device_tokens dt
      WHERE dt.user_id = v_claimed.user_id
        AND dt.is_active = true;
    ELSE
      v_tokens := ARRAY[]::text[];
    END IF;

    v_items := v_items || jsonb_build_object(
      'id', v_claimed.id,
      'user_id', v_claimed.user_id,
      'type', v_claimed.type,
      'title', v_claimed.title,
      'body', v_claimed.body,
      'data', v_claimed.data,
      'request_id', v_claimed.request_id,
      'recipient_id', v_claimed.recipient_id,
      'booking_id', v_claimed.booking_id,
      'schedule_revision', v_claimed.schedule_revision,
      'reminder_offset_minutes', v_claimed.reminder_offset_minutes,
      'retry_count', v_claimed.retry_count,
      'is_still_valid', v_is_valid,
      'invalid_reason', v_invalid_reason,
      'active_fcm_tokens', to_jsonb(v_tokens)
    );
  END LOOP;

  RETURN v_items;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) TO service_role;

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

  RAISE NOTICE 'Phase 16 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
