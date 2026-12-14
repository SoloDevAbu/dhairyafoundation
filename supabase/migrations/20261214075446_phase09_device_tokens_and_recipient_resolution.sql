-- ============================================================================
-- Phase 9, Migration 1: Device Tokens, Notification Read & Emergency Blood
-- Alert Recipient Resolution RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.register_device_token(p_fcm_token, p_platform, p_device_id)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_device_token(
  p_fcm_token text,
  p_platform public.device_platform,
  p_device_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_clean_token text;
  v_clean_device_id text;
  v_row public.device_tokens%ROWTYPE;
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

  v_clean_token := trim(COALESCE(p_fcm_token, ''));
  v_clean_device_id := NULLIF(trim(COALESCE(p_device_id, '')), '');

  IF length(v_clean_token) < 10
     OR length(v_clean_token) > 4096
     OR p_platform IS NULL
     OR (v_clean_device_id IS NOT NULL AND length(v_clean_device_id) > 255)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid FCM token (10-4096 characters), platform, and optional device ID (<= 255 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.device_tokens (
    user_id,
    fcm_token,
    platform,
    device_id,
    is_active,
    last_seen_at
  )
  VALUES (
    v_user_id,
    v_clean_token,
    p_platform,
    v_clean_device_id,
    true,
    now()
  )
  ON CONFLICT (fcm_token) DO UPDATE SET
    user_id = v_user_id,
    platform = EXCLUDED.platform,
    device_id = COALESCE(EXCLUDED.device_id, device_tokens.device_id),
    is_active = true,
    last_seen_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_token(text, public.device_platform, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_token(text, public.device_platform, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.deactivate_device_token(p_fcm_token)
--    Allowed for suspended/deactivated users so logout always cleans up tokens.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.deactivate_device_token(
  p_fcm_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_clean_token text;
  v_deactivated boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_token := trim(COALESCE(p_fcm_token, ''));
  IF v_clean_token = '' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] FCM token is required.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.device_tokens
  SET is_active = false
  WHERE fcm_token = v_clean_token
    AND user_id = v_user_id
    AND is_active = true;

  v_deactivated := FOUND;

  RETURN jsonb_build_object('deactivated', v_deactivated);
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_device_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_device_token(text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.mark_notifications_read(p_notification_ids)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_notification_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_marked_count integer := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_notification_ids IS NULL THEN
    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_user_id
      AND read_at IS NULL;
  ELSE
    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_user_id
      AND id = ANY(p_notification_ids)
      AND read_at IS NULL;
  END IF;

  GET DIAGNOSTICS v_marked_count = ROW_COUNT;

  RETURN jsonb_build_object('marked_count', v_marked_count);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.resolve_blood_request_alert_recipients(
--      p_request_id, p_include_general_app_users, p_limit
--    ) — service_role ONLY
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_blood_request_alert_recipients(
  p_request_id uuid,
  p_include_general_app_users boolean DEFAULT true,
  p_limit integer DEFAULT 500
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_req public.blood_requests%ROWTYPE;
  v_include_general boolean;
  v_limit integer;
  v_recipients jsonb := '[]'::jsonb;
BEGIN
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Blood request ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.blood_requests br
  WHERE br.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Blood request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_include_general := COALESCE(p_include_general_app_users, true);
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 500), 1), 1000);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'user_id', r.user_id,
        'full_name', r.full_name,
        'phone', r.phone,
        'is_matching_donor', r.is_matching_donor,
        'active_fcm_tokens', to_jsonb(r.active_fcm_tokens)
      )
      ORDER BY r.is_matching_donor DESC, r.profile_created_at ASC, r.user_id ASC
    ),
    '[]'::jsonb
  )
  INTO v_recipients
  FROM (
    SELECT
      p.id AS user_id,
      p.full_name,
      p.created_at AS profile_created_at,
      (md.donor_id IS NOT NULL) AS is_matching_donor,
      COALESCE(p.phone, md.donor_phone) AS phone,
      dt_agg.active_fcm_tokens
    FROM public.profiles p
    LEFT JOIN LATERAL (
      SELECT
        bd.id AS donor_id,
        bd.phone AS donor_phone
      FROM public.blood_donors bd
      WHERE bd.user_id = p.id
        AND bd.blood_group = v_req.blood_group
        AND bd.is_available = true
        AND (
          bd.last_donated_on IS NULL
          OR bd.last_donated_on <= (CURRENT_DATE - 90)
        )
      ORDER BY bd.updated_at DESC, bd.id ASC
      LIMIT 1
    ) md ON true
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(
          array_agg(dt.fcm_token ORDER BY dt.last_seen_at DESC, dt.id ASC)
            FILTER (WHERE dt.is_active = true),
          ARRAY[]::text[]
        ) AS active_fcm_tokens
      FROM public.device_tokens dt
      WHERE dt.user_id = p.id
        AND dt.is_active = true
    ) dt_agg
    WHERE p.account_status = 'active'
      AND p.blood_alert_opt_in = true
      AND (v_req.user_id IS NULL OR p.id <> v_req.user_id)
      AND (
        (
          md.donor_id IS NOT NULL
          AND (
            cardinality(dt_agg.active_fcm_tokens) > 0
            OR COALESCE(p.phone, md.donor_phone) IS NOT NULL
          )
        )
        OR (
          v_include_general = true
          AND NOT EXISTS (
            SELECT 1
            FROM public.blood_donors bd_any
            WHERE bd_any.user_id = p.id
          )
          AND cardinality(dt_agg.active_fcm_tokens) > 0
        )
      )
    ORDER BY (md.donor_id IS NOT NULL) DESC, p.created_at ASC, p.id ASC
    LIMIT v_limit
  ) r;

  RETURN v_recipients;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_blood_request_alert_recipients(uuid, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_blood_request_alert_recipients(uuid, boolean, integer) TO service_role;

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

  RAISE NOTICE 'Phase 9 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
