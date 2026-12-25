-- ============================================================================
-- Phase 15, Migration 3 (Task 15.3): Request Owner List, Synchronous Deadline
-- Cancellation, Batch Expiry RPC & pg_cron Scheduling
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.get_my_requests(p_status, p_page, p_page_size)
--    Returns paginated requests owned by the authenticated caller with
--    synchronous effective status evaluation and summary counts.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_requests(
  p_status public.v2_request_status DEFAULT NULL,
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
  v_now timestamptz := now();
  v_emergency_phone text;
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

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT s.emergency_phone
  INTO v_emergency_phone
  FROM public.service_settings s
  WHERE s.id = 1;

  WITH scoped AS (
    SELECT
      ar.id,
      ar.user_id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_lat,
      ar.pickup_lng,
      ar.pickup_address,
      ar.pickup_coarse_label,
      ar.destination_lat,
      ar.destination_lng,
      ar.destination_address,
      ar.destination_coarse_label,
      ar.distance_metres,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      (
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = ar.id
      ) AS recipient_count,
      (
        SELECT count(*)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = ar.id
          AND (
            dr.status = 'selected'
            OR (dr.status = 'accepted' AND (ar.status <> 'collecting' OR ar.expires_at > v_now))
          )
      ) AS accepted_count
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    WHERE ar.user_id = v_user_id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_status = p_status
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
      ar.id,
      ar.user_id,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_lat,
      ar.pickup_lng,
      ar.pickup_address,
      ar.pickup_coarse_label,
      ar.destination_lat,
      ar.destination_lng,
      ar.destination_address,
      ar.destination_coarse_label,
      ar.distance_metres,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      (
        SELECT count(*)::integer
        FROM public.request_recipients rr
        WHERE rr.request_id = ar.id
      ) AS recipient_count,
      (
        SELECT count(*)::integer
        FROM public.driver_responses dr
        WHERE dr.request_id = ar.id
          AND (
            dr.status = 'selected'
            OR (dr.status = 'accepted' AND (ar.status <> 'collecting' OR ar.expires_at > v_now))
          )
      ) AS accepted_count
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    WHERE ar.user_id = v_user_id
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE p_status IS NULL OR effective_status = p_status
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY created_at DESC, id DESC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'contract_version', 'v2',
        'id', p.id,
        'user_id', p.user_id,
        'city_id', p.city_id,
        'city_code', p.city_code,
        'city_label', p.city_label,
        'pickup_lat', p.pickup_lat,
        'pickup_lng', p.pickup_lng,
        'pickup_address', p.pickup_address,
        'pickup_coarse_label', p.pickup_coarse_label,
        'destination_lat', p.destination_lat,
        'destination_lng', p.destination_lng,
        'destination_address', p.destination_address,
        'destination_coarse_label', p.destination_coarse_label,
        'distance_metres', p.distance_metres,
        'status', p.effective_status,
        'expires_at', p.expires_at,
        'cancelled_at', p.cancelled_at,
        'cancellation_reason', p.cancellation_reason,
        'recipient_count', p.recipient_count,
        'accepted_count', p.accepted_count,
        'booking_id', NULL,
        'emergency_phone', v_emergency_phone,
        'created_at', p.created_at,
        'updated_at', p.updated_at
      )
      ORDER BY p.created_at DESC, p.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM paged p;

  RETURN jsonb_build_object(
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

REVOKE ALL ON FUNCTION public.get_my_requests(public.v2_request_status, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_requests(public.v2_request_status, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.cancel_ambulance_request(p_request_id, p_reason, p_idempotency_key)
--    Owner-only cancellation with synchronous deadline enforcement. If already
--    past `expires_at`, closes as `expired` (never `cancelled`) and invalidates
--    pending/accepted responses.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_ambulance_request(
  p_request_id uuid,
  p_reason text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_now timestamptz := now();
  v_clean_reason text;
  v_request_hash text;
  v_idem_row record;
  v_req public.ambulance_requests%ROWTYPE;
  v_updated public.ambulance_requests%ROWTYPE;
  v_inv_count integer := 0;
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

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Request ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Cancellation reason must be 500 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the request owner can cancel this ambulance request.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'request_id', p_request_id,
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
      AND scope = 'cancel_ambulance_request'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_user_id
      AND scope = 'cancel_ambulance_request'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different cancellation payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_req.status = 'expired' THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request has already expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('cancelled', 'confirmed', 'no_drivers_available') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request in status % cannot be cancelled.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  -- Enforce deadline synchronously before cancelling: overdue collecting closes as expired.
  IF v_req.expires_at <= v_now THEN
    UPDATE public.ambulance_requests
    SET status = 'expired'
    WHERE id = v_req.id
    RETURNING * INTO v_updated;

    UPDATE public.driver_responses
    SET status = 'expired'
    WHERE request_id = v_req.id
      AND status IN ('pending', 'accepted');
    GET DIAGNOSTICS v_inv_count = ROW_COUNT;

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
        'expired_responses_count', v_inv_count,
        'reason', 'synchronous_deadline_on_cancel'
      )
    );

    v_result := jsonb_build_object(
      'cancelled', false,
      'expired', true,
      'invalidated_responses_count', v_inv_count,
      'request', to_jsonb(v_updated)
    );
  ELSE
    UPDATE public.ambulance_requests
    SET
      status = 'cancelled',
      cancelled_at = v_now,
      cancellation_reason = v_clean_reason
    WHERE id = v_req.id
    RETURNING * INTO v_updated;

    UPDATE public.driver_responses
    SET status = 'expired'
    WHERE request_id = v_req.id
      AND status IN ('pending', 'accepted');
    GET DIAGNOSTICS v_inv_count = ROW_COUNT;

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
      'request_cancelled',
      'collecting',
      'cancelled',
      v_user_id,
      'user',
      jsonb_build_object(
        'reason', v_clean_reason,
        'invalidated_responses_count', v_inv_count
      )
    );

    v_result := jsonb_build_object(
      'cancelled', true,
      'expired', false,
      'invalidated_responses_count', v_inv_count,
      'request', to_jsonb(v_updated)
    );
  END IF;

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
      'cancel_ambulance_request',
      p_idempotency_key::text,
      v_request_hash,
      200,
      v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_ambulance_request(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_ambulance_request(uuid, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Internal RPC: public.expire_ambulance_requests(p_batch_size) (service_role ONLY)
--    Idempotent batch expiry closing overdue `collecting` requests and their
--    pending/accepted responses as `expired`. Never touches cancelled/confirmed rows.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_ambulance_requests(
  p_batch_size integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_req record;
  v_expired_req_count integer := 0;
  v_expired_resp_total integer := 0;
  v_resp_count integer := 0;
  v_req_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 1000 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_batch_size must be an integer between 1 and 1000.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_req IN
    SELECT ar.id, ar.expires_at
    FROM public.ambulance_requests ar
    WHERE ar.status = 'collecting'
      AND ar.expires_at <= v_now
    ORDER BY ar.expires_at ASC, ar.id ASC
    LIMIT p_batch_size
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.ambulance_requests
    SET status = 'expired'
    WHERE id = v_req.id;

    UPDATE public.driver_responses
    SET status = 'expired'
    WHERE request_id = v_req.id
      AND status IN ('pending', 'accepted');
    GET DIAGNOSTICS v_resp_count = ROW_COUNT;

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
        'expired_responses_count', v_resp_count
      )
    );

    v_expired_req_count := v_expired_req_count + 1;
    v_expired_resp_total := v_expired_resp_total + v_resp_count;
    v_req_ids := array_append(v_req_ids, v_req.id);
  END LOOP;

  RETURN jsonb_build_object(
    'expired_requests_count', v_expired_req_count,
    'expired_responses_count', v_expired_resp_total,
    'request_ids', to_jsonb(v_req_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expire_ambulance_requests(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_ambulance_requests(integer) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Internal Cron Helper: public.dispatch_due_booking_notifications_cron()
--    Supersedes obsolete V2 request intents and invokes the Edge worker when
--    `pg_net` + Vault delivery secrets are configured.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dispatch_due_booking_notifications_cron()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_superseded_count integer := 0;
  v_due_count integer := 0;
  v_supabase_url text;
  v_service_key text;
  v_pg_net_request_id bigint;
BEGIN
  UPDATE public.notifications n
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN n.fcm_status = 'pending' THEN 'skipped' ELSE n.fcm_status END,
    fcm_error = COALESCE(n.fcm_error, 'obsolete_request_state')
  FROM public.ambulance_requests ar
  WHERE n.request_id = ar.id
    AND n.type = 'v2_ambulance_request'
    AND n.delivery_state IN ('pending', 'retry_scheduled')
    AND (ar.status <> 'collecting' OR ar.expires_at <= v_now);
  GET DIAGNOSTICS v_superseded_count = ROW_COUNT;

  SELECT count(*)::integer
  INTO v_due_count
  FROM public.notifications n
  WHERE (n.request_id IS NOT NULL OR n.booking_id IS NOT NULL)
    AND n.channel = 'fcm'
    AND (
      (n.delivery_state = 'pending' AND n.due_at <= v_now)
      OR (n.delivery_state = 'retry_scheduled' AND COALESCE(n.next_retry_at, n.due_at) <= v_now)
    );

  IF v_due_count > 0 AND to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NOT NULL THEN
    IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
      BEGIN
        EXECUTE $q$
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'supabase_url'
          LIMIT 1
        $q$ INTO v_supabase_url;

        EXECUTE $q$
          SELECT decrypted_secret
          FROM vault.decrypted_secrets
          WHERE name = 'service_role_key'
          LIMIT 1
        $q$ INTO v_service_key;
      EXCEPTION WHEN OTHERS THEN
        v_supabase_url := NULL;
        v_service_key := NULL;
      END;
    END IF;

    IF v_supabase_url IS NOT NULL AND v_service_key IS NOT NULL THEN
      BEGIN
        EXECUTE $q$
          SELECT net.http_post(
            url := $1 || '/functions/v1/deliver-booking-notifications',
            headers := jsonb_build_object(
              'Content-Type', 'application/json',
              'Authorization', 'Bearer ' || $2
            ),
            body := '{"batch_size": 50}'::jsonb
          )
        $q$
        INTO v_pg_net_request_id
        USING rtrim(v_supabase_url, '/'), v_service_key;
      EXCEPTION WHEN OTHERS THEN
        v_pg_net_request_id := NULL;
      END;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'superseded_count', v_superseded_count,
    'due_count', v_due_count,
    'pg_net_request_id', v_pg_net_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_due_booking_notifications_cron() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_booking_notifications_cron() TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Defensive pg_cron Job Registration:
--    - `dhairya-expire-ambulance-requests` (every minute)
--    - `dhairya-deliver-booking-notifications` (every minute)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_pg_cron boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_available_extensions
    WHERE name = 'pg_cron'
  ) INTO v_has_pg_cron;

  IF NOT v_has_pg_cron THEN
    RAISE NOTICE 'pg_cron not available in pg_available_extensions; skipping V2 cron job registration.';
    RETURN;
  END IF;

  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not enable pg_cron extension (%): skipping V2 cron job registration.', SQLERRM;
    RETURN;
  END;

  IF to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'cron.job table not accessible; skipping V2 cron job registration.';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'dhairya-expire-ambulance-requests'
  ) THEN
    BEGIN
      PERFORM cron.schedule(
        'dhairya-expire-ambulance-requests',
        '* * * * *',
        'SELECT public.expire_ambulance_requests(100);'
      );
      RAISE NOTICE 'Scheduled pg_cron job dhairya-expire-ambulance-requests every minute.';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron dhairya-expire-ambulance-requests scheduling skipped (%).', SQLERRM;
    END;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'dhairya-deliver-booking-notifications'
  ) THEN
    BEGIN
      PERFORM cron.schedule(
        'dhairya-deliver-booking-notifications',
        '* * * * *',
        'SELECT public.dispatch_due_booking_notifications_cron();'
      );
      RAISE NOTICE 'Scheduled pg_cron job dhairya-deliver-booking-notifications every minute.';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron dhairya-deliver-booking-notifications scheduling skipped (%).', SQLERRM;
    END;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 6. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 15 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
