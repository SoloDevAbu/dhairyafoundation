-- ============================================================================
-- Phase 15, Migration 2 (Task 15.2): Driver Incoming Requests Inbox &
-- Bounded Durable Notification Delivery Claim/Finalization RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.list_incoming_requests(p_status, p_page, p_page_size)
--    Driver-scoped V2 inbox exposing ONLY coarse route labels, distance,
--    driver's own rate/estimate preview, deadline, and response status.
--    Never exposes exact owner addresses, coordinates, or owner identity.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_incoming_requests(
  p_status public.v2_response_status DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_now timestamptz := now();
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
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

  SELECT *
  INTO v_rider
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[FORBIDDEN] A driver profile is required to view incoming requests.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  WITH scoped AS (
    SELECT
      rr.id AS recipient_id,
      rr.request_id,
      rr.invited_at,
      ar.pickup_coarse_label,
      ar.destination_coarse_label,
      ar.distance_metres,
      ar.expires_at,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_request_status,
      CASE
        WHEN ar.status = 'collecting'
         AND ar.expires_at <= v_now
         AND dr.status IN ('pending', 'accepted')
        THEN 'expired'::public.v2_response_status
        ELSE dr.status
      END AS effective_response_status,
      COALESCE(dr.rate_paise_per_km, v_rider.rate_paise_per_km) AS preview_rate_paise_per_km,
      COALESCE(
        dr.estimated_fare_paise,
        CASE
          WHEN v_rider.rate_paise_per_km IS NOT NULL AND v_rider.rate_paise_per_km > 0 THEN
            round((ar.distance_metres::numeric * v_rider.rate_paise_per_km::numeric) / 1000.0)::integer
          ELSE NULL
        END
      ) AS preview_estimated_fare_paise
    FROM public.request_recipients rr
    JOIN public.ambulance_requests ar ON ar.id = rr.request_id
    JOIN public.driver_responses dr ON dr.recipient_id = rr.id
    WHERE rr.rider_id = v_rider.id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_response_status = p_status
  )
  SELECT count(*)::integer
  INTO v_total
  FROM filtered;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  WITH scoped AS (
    SELECT
      rr.id AS recipient_id,
      rr.request_id,
      rr.invited_at,
      ar.pickup_coarse_label,
      ar.destination_coarse_label,
      ar.distance_metres,
      ar.expires_at,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_request_status,
      CASE
        WHEN ar.status = 'collecting'
         AND ar.expires_at <= v_now
         AND dr.status IN ('pending', 'accepted')
        THEN 'expired'::public.v2_response_status
        ELSE dr.status
      END AS effective_response_status,
      COALESCE(dr.rate_paise_per_km, v_rider.rate_paise_per_km) AS preview_rate_paise_per_km,
      COALESCE(
        dr.estimated_fare_paise,
        CASE
          WHEN v_rider.rate_paise_per_km IS NOT NULL AND v_rider.rate_paise_per_km > 0 THEN
            round((ar.distance_metres::numeric * v_rider.rate_paise_per_km::numeric) / 1000.0)::integer
          ELSE NULL
        END
      ) AS preview_estimated_fare_paise
    FROM public.request_recipients rr
    JOIN public.ambulance_requests ar ON ar.id = rr.request_id
    JOIN public.driver_responses dr ON dr.recipient_id = rr.id
    WHERE rr.rider_id = v_rider.id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_response_status = p_status
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY invited_at DESC, recipient_id DESC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'recipient_id', p.recipient_id,
        'request_id', p.request_id,
        'pickup_coarse_label', p.pickup_coarse_label,
        'destination_coarse_label', p.destination_coarse_label,
        'distance_metres', p.distance_metres,
        'rate_paise_per_km', p.preview_rate_paise_per_km,
        'estimated_fare_paise', p.preview_estimated_fare_paise,
        'expires_at', p.expires_at,
        'response_status', p.effective_response_status,
        'request_status', p.effective_request_status,
        'invited_at', p.invited_at
      )
      ORDER BY p.invited_at DESC, p.recipient_id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM paged p;

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'items', v_items,
    'pagination', jsonb_build_object(
      'page', p_page,
      'page_size', p_page_size,
      'total', v_total,
      'total_pages', v_total_pages
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_incoming_requests(public.v2_response_status, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_incoming_requests(public.v2_response_status, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Internal RPC: public.claim_due_notification_intents(...) (service_role ONLY)
--    Claims a bounded batch of due V2 notification intents with SKIP LOCKED,
--    rechecking current request, invitation/response, and driver eligibility
--    before returning active device tokens for FCM dispatch.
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
-- 3. Internal RPC: public.finalize_notification_intent_delivery(...)
--    Atomically updates intent state, retry backoff, per-device results, and
--    retires invalid FCM device tokens.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_notification_intent_delivery(
  p_notification_id uuid,
  p_delivery_state text,
  p_fcm_status public.notification_delivery_status,
  p_fcm_error text DEFAULT NULL,
  p_invalid_tokens text[] DEFAULT ARRAY[]::text[],
  p_device_results jsonb DEFAULT '[]'::jsonb,
  p_retry_count integer DEFAULT NULL,
  p_next_retry_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_deactivated_count integer := 0;
  v_updated public.notifications%ROWTYPE;
BEGIN
  IF p_notification_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Notification ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_delivery_state NOT IN (
    'delivered',
    'partial',
    'retry_scheduled',
    'failed',
    'skipped',
    'superseded'
  ) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid delivery_state: %', p_delivery_state
      USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(array_length(p_invalid_tokens, 1), 0) > 0 THEN
    UPDATE public.device_tokens
    SET is_active = false
    WHERE fcm_token = ANY (p_invalid_tokens)
      AND is_active = true;
    GET DIAGNOSTICS v_deactivated_count = ROW_COUNT;
  END IF;

  UPDATE public.notifications
  SET
    delivery_state = p_delivery_state,
    fcm_status = p_fcm_status,
    fcm_error = p_fcm_error,
    device_results = COALESCE(p_device_results, '[]'::jsonb),
    retry_count = COALESCE(p_retry_count, retry_count),
    next_retry_at = p_next_retry_at,
    delivered_at = CASE
      WHEN p_delivery_state IN ('delivered', 'partial') THEN COALESCE(delivered_at, v_now)
      ELSE delivered_at
    END
  WHERE id = p_notification_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Notification intent not found.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'notification_id', v_updated.id,
    'delivery_state', v_updated.delivery_state,
    'fcm_status', v_updated.fcm_status,
    'retry_count', v_updated.retry_count,
    'next_retry_at', v_updated.next_retry_at,
    'deactivated_tokens_count', v_deactivated_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_notification_intent_delivery(uuid, text, public.notification_delivery_status, text, text[], jsonb, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_notification_intent_delivery(uuid, text, public.notification_delivery_status, text, text[], jsonb, integer, timestamptz) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 15 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
