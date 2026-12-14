-- ============================================================================
-- Phase 10, Migration 2: Standardized Paginated Admin Operational Query RPCs
-- ============================================================================
-- All RPCs enforce active-admin authorization, strict pagination bounds,
-- allowlisted sorting via static CASE expressions (zero dynamic SQL
-- concatenation), and return { items, pagination }.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_list_riders(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_riders(
  p_approval_status public.rider_approval_status DEFAULT NULL,
  p_is_online boolean DEFAULT NULL,
  p_is_dues_blocked boolean DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_sort_by text DEFAULT 'created_at',
  p_sort_dir text DEFAULT 'desc',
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
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_sort_by text;
  v_sort_dir text;
  v_clean_search text;
  v_escaped_search text;
  v_stale_seconds integer := 60;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_by := lower(trim(COALESCE(p_sort_by, '')));
  IF v_sort_by NOT IN ('created_at', 'commission_due_paise', 'unpaid_cash_rides_count', 'last_online_at') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_by value. Allowed: created_at, commission_due_paise, unpaid_cash_rides_count, last_online_at.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_dir := lower(trim(COALESCE(p_sort_dir, '')));
  IF v_sort_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_dir value. Allowed: asc, desc.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_search := NULLIF(trim(COALESCE(p_search, '')), '');
  IF v_clean_search IS NOT NULL THEN
    IF length(v_clean_search) > 120 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Search query must be 120 characters or fewer.'
        USING ERRCODE = 'P0001';
    END IF;
    v_escaped_search := replace(replace(replace(v_clean_search, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  SELECT COALESCE(location_stale_seconds, 60)
  INTO v_stale_seconds
  FROM public.service_settings
  WHERE id = 1;
  v_stale_seconds := COALESCE(v_stale_seconds, 60);

  SELECT count(*)::integer
  INTO v_total
  FROM public.riders r
  JOIN public.profiles p ON p.id = r.user_id
  WHERE (p_approval_status IS NULL OR r.approval_status = p_approval_status)
    AND (p_is_online IS NULL OR r.is_online = p_is_online)
    AND (p_is_dues_blocked IS NULL OR r.is_dues_blocked = p_is_dues_blocked)
    AND (
      v_escaped_search IS NULL
      OR p.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(p.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR r.vehicle_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR r.driving_license_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
    );

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  WITH paged AS (
    SELECT
      row_number() OVER () AS rn,
      sub.item
    FROM (
      SELECT
        to_jsonb(r) || jsonb_build_object(
          'profile', jsonb_build_object(
            'id', p.id,
            'full_name', p.full_name,
            'phone', p.phone,
            'email', p.email,
            'account_status', p.account_status
          ),
          'location', CASE
            WHEN rl.rider_id IS NOT NULL THEN jsonb_build_object(
              'latitude', rl.latitude,
              'longitude', rl.longitude,
              'updated_at', rl.updated_at,
              'is_fresh', (rl.updated_at >= now() - make_interval(secs => v_stale_seconds))
            )
            ELSE NULL
          END
        ) AS item
      FROM public.riders r
      JOIN public.profiles p ON p.id = r.user_id
      LEFT JOIN public.rider_locations rl ON rl.rider_id = r.id
      WHERE (p_approval_status IS NULL OR r.approval_status = p_approval_status)
        AND (p_is_online IS NULL OR r.is_online = p_is_online)
        AND (p_is_dues_blocked IS NULL OR r.is_dues_blocked = p_is_dues_blocked)
        AND (
          v_escaped_search IS NULL
          OR p.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(p.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR r.vehicle_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR r.driving_license_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
        )
      ORDER BY
        CASE WHEN v_sort_by = 'created_at' AND v_sort_dir = 'asc' THEN r.created_at END ASC,
        CASE WHEN v_sort_by = 'created_at' AND v_sort_dir = 'desc' THEN r.created_at END DESC,
        CASE WHEN v_sort_by = 'commission_due_paise' AND v_sort_dir = 'asc' THEN r.commission_due_paise END ASC,
        CASE WHEN v_sort_by = 'commission_due_paise' AND v_sort_dir = 'desc' THEN r.commission_due_paise END DESC,
        CASE WHEN v_sort_by = 'unpaid_cash_rides_count' AND v_sort_dir = 'asc' THEN r.unpaid_cash_rides_count END ASC,
        CASE WHEN v_sort_by = 'unpaid_cash_rides_count' AND v_sort_dir = 'desc' THEN r.unpaid_cash_rides_count END DESC,
        CASE WHEN v_sort_by = 'last_online_at' AND v_sort_dir = 'asc' THEN r.last_online_at END ASC NULLS LAST,
        CASE WHEN v_sort_by = 'last_online_at' AND v_sort_dir = 'desc' THEN r.last_online_at END DESC NULLS LAST,
        r.id DESC
      LIMIT p_page_size
      OFFSET (p_page::bigint - 1) * p_page_size
    ) sub
  )
  SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
  INTO v_items
  FROM paged;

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

REVOKE ALL ON FUNCTION public.admin_list_riders(public.rider_approval_status, boolean, boolean, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_riders(public.rider_approval_status, boolean, boolean, text, text, text, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_list_bookings(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_bookings(
  p_status public.booking_status DEFAULT NULL,
  p_payment_method public.ride_payment_method DEFAULT NULL,
  p_fare_dispute_status public.fare_dispute_status DEFAULT NULL,
  p_only_fare_mismatch boolean DEFAULT false,
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_sort_by text DEFAULT 'created_at',
  p_sort_dir text DEFAULT 'desc',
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
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_sort_by text;
  v_sort_dir text;
  v_clean_search text;
  v_escaped_search text;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_from_date IS NOT NULL AND p_to_date IS NOT NULL AND p_from_date > p_to_date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_by := lower(trim(COALESCE(p_sort_by, '')));
  IF v_sort_by NOT IN ('created_at', 'agreed_fare_paise', 'completed_at', 'status') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_by value. Allowed: created_at, agreed_fare_paise, completed_at, status.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_dir := lower(trim(COALESCE(p_sort_dir, '')));
  IF v_sort_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_dir value. Allowed: asc, desc.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_search := NULLIF(trim(COALESCE(p_search, '')), '');
  IF v_clean_search IS NOT NULL THEN
    IF length(v_clean_search) > 120 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Search query must be 120 characters or fewer.'
        USING ERRCODE = 'P0001';
    END IF;
    v_escaped_search := replace(replace(replace(v_clean_search, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.bookings b
  JOIN public.profiles pu ON pu.id = b.user_id
  WHERE (p_status IS NULL OR b.status = p_status)
    AND (p_payment_method IS NULL OR b.payment_method = p_payment_method)
    AND (p_fare_dispute_status IS NULL OR b.fare_dispute_status = p_fare_dispute_status)
    AND (NOT COALESCE(p_only_fare_mismatch, false) OR b.fare_mismatch = true)
    AND (p_from_date IS NULL OR b.created_at >= p_from_date)
    AND (p_to_date IS NULL OR b.created_at <= p_to_date)
    AND (
      v_escaped_search IS NULL
      OR b.booking_code ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR b.pickup_address ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR b.destination_address ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(b.patient_name, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR pu.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(pu.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
    );

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  WITH paged AS (
    SELECT
      row_number() OVER () AS rn,
      sub.item
    FROM (
      SELECT
        to_jsonb(b) || jsonb_build_object(
          'passenger', jsonb_build_object(
            'id', pu.id,
            'full_name', pu.full_name,
            'phone', pu.phone,
            'email', pu.email
          ),
          'assigned_rider', CASE
            WHEN r.id IS NOT NULL THEN jsonb_build_object(
              'id', r.id,
              'user_id', r.user_id,
              'full_name', pr.full_name,
              'phone', pr.phone,
              'vehicle_number', r.vehicle_number,
              'vehicle_type', r.vehicle_type
            )
            ELSE NULL
          END
        ) AS item
      FROM public.bookings b
      JOIN public.profiles pu ON pu.id = b.user_id
      LEFT JOIN public.riders r ON r.id = b.assigned_rider_id
      LEFT JOIN public.profiles pr ON pr.id = r.user_id
      WHERE (p_status IS NULL OR b.status = p_status)
        AND (p_payment_method IS NULL OR b.payment_method = p_payment_method)
        AND (p_fare_dispute_status IS NULL OR b.fare_dispute_status = p_fare_dispute_status)
        AND (NOT COALESCE(p_only_fare_mismatch, false) OR b.fare_mismatch = true)
        AND (p_from_date IS NULL OR b.created_at >= p_from_date)
        AND (p_to_date IS NULL OR b.created_at <= p_to_date)
        AND (
          v_escaped_search IS NULL
          OR b.booking_code ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR b.pickup_address ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR b.destination_address ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(b.patient_name, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR pu.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(pu.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
        )
      ORDER BY
        CASE WHEN v_sort_by = 'created_at' AND v_sort_dir = 'asc' THEN b.created_at END ASC,
        CASE WHEN v_sort_by = 'created_at' AND v_sort_dir = 'desc' THEN b.created_at END DESC,
        CASE WHEN v_sort_by = 'agreed_fare_paise' AND v_sort_dir = 'asc' THEN b.agreed_fare_paise END ASC NULLS LAST,
        CASE WHEN v_sort_by = 'agreed_fare_paise' AND v_sort_dir = 'desc' THEN b.agreed_fare_paise END DESC NULLS LAST,
        CASE WHEN v_sort_by = 'completed_at' AND v_sort_dir = 'asc' THEN b.completed_at END ASC NULLS LAST,
        CASE WHEN v_sort_by = 'completed_at' AND v_sort_dir = 'desc' THEN b.completed_at END DESC NULLS LAST,
        CASE WHEN v_sort_by = 'status' AND v_sort_dir = 'asc' THEN b.status::text END ASC,
        CASE WHEN v_sort_by = 'status' AND v_sort_dir = 'desc' THEN b.status::text END DESC,
        b.id DESC
      LIMIT p_page_size
      OFFSET (p_page::bigint - 1) * p_page_size
    ) sub
  )
  SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
  INTO v_items
  FROM paged;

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

REVOKE ALL ON FUNCTION public.admin_list_bookings(public.booking_status, public.ride_payment_method, public.fare_dispute_status, boolean, timestamptz, timestamptz, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_bookings(public.booking_status, public.ride_payment_method, public.fare_dispute_status, boolean, timestamptz, timestamptz, text, text, text, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_list_financial_records(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_financial_records(
  p_record_type text,
  p_status text DEFAULT NULL,
  p_rider_id uuid DEFAULT NULL,
  p_requires_80g boolean DEFAULT NULL,
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL,
  p_sort_dir text DEFAULT 'desc',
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
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_record_type text;
  v_clean_status text;
  v_sort_dir text;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_record_type := lower(trim(COALESCE(p_record_type, '')));
  IF v_record_type NOT IN ('ride_payments', 'commission_settlements', 'commission_ledger', 'donations') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid record_type. Allowed: ride_payments, commission_settlements, commission_ledger, donations.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_from_date IS NOT NULL AND p_to_date IS NOT NULL AND p_from_date > p_to_date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_dir := lower(trim(COALESCE(p_sort_dir, '')));
  IF v_sort_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_dir value. Allowed: asc, desc.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_status := NULLIF(lower(trim(COALESCE(p_status, ''))), '');

  IF v_record_type = 'ride_payments' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.ride_payments rp
    WHERE (v_clean_status IS NULL OR rp.status::text = v_clean_status)
      AND (p_rider_id IS NULL OR rp.rider_id = p_rider_id)
      AND (p_from_date IS NULL OR rp.created_at >= p_from_date)
      AND (p_to_date IS NULL OR rp.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          (to_jsonb(rp) - 'raw_payload') || jsonb_build_object(
            'booking_code', b.booking_code,
            'payer_name', p.full_name,
            'payer_phone', p.phone
          ) AS item
        FROM public.ride_payments rp
        LEFT JOIN public.bookings b ON b.id = rp.booking_id
        LEFT JOIN public.profiles p ON p.id = rp.user_id
        WHERE (v_clean_status IS NULL OR rp.status::text = v_clean_status)
          AND (p_rider_id IS NULL OR rp.rider_id = p_rider_id)
          AND (p_from_date IS NULL OR rp.created_at >= p_from_date)
          AND (p_to_date IS NULL OR rp.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN rp.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rp.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN rp.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rp.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSIF v_record_type = 'commission_settlements' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.rider_commission_settlements rcs
    WHERE (v_clean_status IS NULL OR rcs.status::text = v_clean_status)
      AND (p_rider_id IS NULL OR rcs.rider_id = p_rider_id)
      AND (p_from_date IS NULL OR rcs.created_at >= p_from_date)
      AND (p_to_date IS NULL OR rcs.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          (to_jsonb(rcs) - 'raw_payload') || jsonb_build_object(
            'rider_name', p.full_name,
            'rider_phone', p.phone,
            'vehicle_number', r.vehicle_number
          ) AS item
        FROM public.rider_commission_settlements rcs
        LEFT JOIN public.riders r ON r.id = rcs.rider_id
        LEFT JOIN public.profiles p ON p.id = r.user_id
        WHERE (v_clean_status IS NULL OR rcs.status::text = v_clean_status)
          AND (p_rider_id IS NULL OR rcs.rider_id = p_rider_id)
          AND (p_from_date IS NULL OR rcs.created_at >= p_from_date)
          AND (p_to_date IS NULL OR rcs.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN rcs.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rcs.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN rcs.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rcs.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSIF v_record_type = 'commission_ledger' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.rider_commission_ledger rcl
    WHERE (v_clean_status IS NULL OR rcl.entry_type::text = v_clean_status)
      AND (p_rider_id IS NULL OR rcl.rider_id = p_rider_id)
      AND (p_from_date IS NULL OR rcl.created_at >= p_from_date)
      AND (p_to_date IS NULL OR rcl.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          to_jsonb(rcl) || jsonb_build_object(
            'rider_name', p.full_name,
            'booking_code', b.booking_code
          ) AS item
        FROM public.rider_commission_ledger rcl
        LEFT JOIN public.riders r ON r.id = rcl.rider_id
        LEFT JOIN public.profiles p ON p.id = r.user_id
        LEFT JOIN public.bookings b ON b.id = rcl.booking_id
        WHERE (v_clean_status IS NULL OR rcl.entry_type::text = v_clean_status)
          AND (p_rider_id IS NULL OR rcl.rider_id = p_rider_id)
          AND (p_from_date IS NULL OR rcl.created_at >= p_from_date)
          AND (p_to_date IS NULL OR rcl.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN rcl.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rcl.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN rcl.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN rcl.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSE
    -- donations
    SELECT count(*)::integer
    INTO v_total
    FROM public.donations d
    WHERE (v_clean_status IS NULL OR d.status::text = v_clean_status)
      AND (p_requires_80g IS NULL OR d.requires_80g = p_requires_80g)
      AND (p_from_date IS NULL OR d.created_at >= p_from_date)
      AND (p_to_date IS NULL OR d.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          (to_jsonb(d) - 'raw_payload') AS item
        FROM public.donations d
        WHERE (v_clean_status IS NULL OR d.status::text = v_clean_status)
          AND (p_requires_80g IS NULL OR d.requires_80g = p_requires_80g)
          AND (p_from_date IS NULL OR d.created_at >= p_from_date)
          AND (p_to_date IS NULL OR d.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN d.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN d.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN d.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN d.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;
  END IF;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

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

REVOKE ALL ON FUNCTION public.admin_list_financial_records(text, text, uuid, boolean, timestamptz, timestamptz, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_financial_records(text, text, uuid, boolean, timestamptz, timestamptz, text, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_list_operations_queue(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_operations_queue(
  p_queue_type text,
  p_status text DEFAULT NULL,
  p_blood_group public.blood_group DEFAULT NULL,
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL,
  p_sort_dir text DEFAULT 'desc',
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
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_queue_type text;
  v_clean_status text;
  v_sort_dir text;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_actor_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_actor_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_admin() THEN
      RAISE EXCEPTION '[FORBIDDEN] Admin access is required.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_queue_type := lower(trim(COALESCE(p_queue_type, '')));
  IF v_queue_type NOT IN ('rider_applications', 'blood_requests', 'complaints', 'contact_enquiries', 'audit_logs') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid queue_type. Allowed: rider_applications, blood_requests, complaints, contact_enquiries, audit_logs.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_from_date IS NOT NULL AND p_to_date IS NOT NULL AND p_from_date > p_to_date THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort_dir := lower(trim(COALESCE(p_sort_dir, '')));
  IF v_sort_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_dir value. Allowed: asc, desc.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_status := NULLIF(lower(trim(COALESCE(p_status, ''))), '');

  IF v_queue_type = 'rider_applications' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.rider_applications ra
    WHERE (v_clean_status IS NULL OR ra.status::text = v_clean_status)
      AND (p_from_date IS NULL OR ra.created_at >= p_from_date)
      AND (p_to_date IS NULL OR ra.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT to_jsonb(ra) AS item
        FROM public.rider_applications ra
        WHERE (v_clean_status IS NULL OR ra.status::text = v_clean_status)
          AND (p_from_date IS NULL OR ra.created_at >= p_from_date)
          AND (p_to_date IS NULL OR ra.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN ra.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN ra.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN ra.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN ra.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSIF v_queue_type = 'blood_requests' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.blood_requests br
    WHERE (v_clean_status IS NULL OR br.status::text = v_clean_status)
      AND (p_blood_group IS NULL OR br.blood_group = p_blood_group)
      AND (p_from_date IS NULL OR br.created_at >= p_from_date)
      AND (p_to_date IS NULL OR br.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT to_jsonb(br) AS item
        FROM public.blood_requests br
        WHERE (v_clean_status IS NULL OR br.status::text = v_clean_status)
          AND (p_blood_group IS NULL OR br.blood_group = p_blood_group)
          AND (p_from_date IS NULL OR br.created_at >= p_from_date)
          AND (p_to_date IS NULL OR br.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN br.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN br.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN br.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN br.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSIF v_queue_type = 'complaints' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.complaints c
    WHERE (v_clean_status IS NULL OR c.status::text = v_clean_status)
      AND (p_from_date IS NULL OR c.created_at >= p_from_date)
      AND (p_to_date IS NULL OR c.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          to_jsonb(c) || jsonb_build_object(
            'reporter_name', p.full_name,
            'reporter_phone', p.phone,
            'booking_code', b.booking_code
          ) AS item
        FROM public.complaints c
        LEFT JOIN public.profiles p ON p.id = c.reporter_user_id
        LEFT JOIN public.bookings b ON b.id = c.booking_id
        WHERE (v_clean_status IS NULL OR c.status::text = v_clean_status)
          AND (p_from_date IS NULL OR c.created_at >= p_from_date)
          AND (p_to_date IS NULL OR c.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN c.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN c.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN c.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN c.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSIF v_queue_type = 'contact_enquiries' THEN
    SELECT count(*)::integer
    INTO v_total
    FROM public.contact_enquiries ce
    WHERE (v_clean_status IS NULL OR ce.status = v_clean_status)
      AND (p_from_date IS NULL OR ce.created_at >= p_from_date)
      AND (p_to_date IS NULL OR ce.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT to_jsonb(ce) AS item
        FROM public.contact_enquiries ce
        WHERE (v_clean_status IS NULL OR ce.status = v_clean_status)
          AND (p_from_date IS NULL OR ce.created_at >= p_from_date)
          AND (p_to_date IS NULL OR ce.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN ce.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN ce.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN ce.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN ce.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;

  ELSE
    -- audit_logs
    SELECT count(*)::integer
    INTO v_total
    FROM public.audit_logs al
    WHERE (
        v_clean_status IS NULL
        OR lower(al.action) = v_clean_status
        OR lower(al.entity_type) = v_clean_status
      )
      AND (p_from_date IS NULL OR al.created_at >= p_from_date)
      AND (p_to_date IS NULL OR al.created_at <= p_to_date);

    WITH paged AS (
      SELECT row_number() OVER () AS rn, sub.item
      FROM (
        SELECT
          to_jsonb(al) || jsonb_build_object(
            'actor_name', p.full_name,
            'actor_email', p.email
          ) AS item
        FROM public.audit_logs al
        LEFT JOIN public.profiles p ON p.id = al.actor_id
        WHERE (
            v_clean_status IS NULL
            OR lower(al.action) = v_clean_status
            OR lower(al.entity_type) = v_clean_status
          )
          AND (p_from_date IS NULL OR al.created_at >= p_from_date)
          AND (p_to_date IS NULL OR al.created_at <= p_to_date)
        ORDER BY
          CASE WHEN v_sort_dir = 'asc' THEN al.created_at END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN al.created_at END DESC,
          CASE WHEN v_sort_dir = 'asc' THEN al.id END ASC,
          CASE WHEN v_sort_dir = 'desc' THEN al.id END DESC
        LIMIT p_page_size
        OFFSET (p_page::bigint - 1) * p_page_size
      ) sub
    )
    SELECT COALESCE(jsonb_agg(item ORDER BY rn ASC), '[]'::jsonb)
    INTO v_items
    FROM paged;
  END IF;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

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

REVOKE ALL ON FUNCTION public.admin_list_operations_queue(text, text, public.blood_group, timestamptz, timestamptz, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_operations_queue(text, text, public.blood_group, timestamptz, timestamptz, text, integer, integer) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 10 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
