-- ============================================================================
-- Phase 16, Migration 2 (Task 16.2): Owner-Scoped Comparison Projections,
-- Isolated Rating Aggregates, Verified Facilities & Ambulance Profile RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Internal Helper: Expire Single Overdue Request (service_role ONLY)
--    Used by Edge wrappers when a read encounters an overdue `collecting` row.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_single_ambulance_request(
  p_request_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_req public.ambulance_requests%ROWTYPE;
  v_resp_count integer := 0;
BEGIN
  IF p_request_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'collecting' OR v_req.expires_at > v_now THEN
    RETURN false;
  END IF;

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
      'expired_responses_count', v_resp_count,
      'reason', 'synchronous_deadline_on_read'
    )
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_single_ambulance_request(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_single_ambulance_request(uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.get_request_responses(p_request_id, p_category, p_sort)
--    Owner-scoped projection of currently eligible `accepted` responses.
--    Aggregates completed `ride_feedback` per rider_id in an isolated CTE so
--    facility/photo joins never multiply `review_count`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_request_responses(
  p_request_id uuid,
  p_category public.ambulance_category DEFAULT NULL,
  p_sort text DEFAULT 'accepted_at'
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
  v_user_id uuid;
  v_now timestamptz := now();
  v_sort text;
  v_req public.ambulance_requests%ROWTYPE;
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
  v_user_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Request ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_sort := COALESCE(NULLIF(trim(p_sort), ''), 'accepted_at');
  IF v_sort NOT IN ('accepted_at', 'fare_asc', 'rating_desc') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort option. Allowed values: accepted_at, fare_asc, rating_desc.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_service_role AND v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the request owner can compare responses for this request.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('confirmed', 'cancelled', 'no_drivers_available') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request is not collecting responses (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  WITH feedback_agg AS (
    SELECT
      rf.rider_id,
      round(avg(rf.rating)::numeric, 2)::double precision AS average_rating,
      count(*)::integer AS review_count
    FROM public.ride_feedback rf
    JOIN public.bookings b ON b.id = rf.booking_id
    WHERE b.status::text = 'completed'
    GROUP BY rf.rider_id
  ),
  eligible_cards AS (
    SELECT
      dr.id AS response_id,
      COALESCE(NULLIF(trim(p.full_name), ''), 'Verified Driver') AS driver_name,
      dp.storage_path AS driver_portrait_storage_path,
      ap.storage_path AS ambulance_photo_storage_path,
      true AS verified,
      a.category,
      COALESCE(
        (
          SELECT array_agg(af.label ORDER BY af.label ASC, af.id ASC)
          FROM public.ambulance_facility_assignments afa
          JOIN public.ambulance_facilities af ON af.id = afa.facility_id
          WHERE afa.ambulance_id = a.id
            AND afa.verification_status = 'verified'
            AND af.is_active = true
        ),
        ARRAY[]::text[]
      ) AS facilities,
      fa.average_rating,
      COALESCE(fa.review_count, 0)::integer AS review_count,
      dr.rate_paise_per_km,
      dr.estimated_fare_paise,
      dr.responded_at AS accepted_at,
      v_req.expires_at
    FROM public.driver_responses dr
    JOIN public.riders r ON r.id = dr.rider_id
    JOIN public.profiles p ON p.id = r.user_id
    JOIN public.ambulances a
      ON a.id = dr.ambulance_id
     AND a.rider_id = r.id
     AND a.is_primary = true
     AND a.review_status = 'approved'
    JOIN public.driver_portraits dp
      ON dp.id = r.approved_portrait_id
     AND dp.rider_id = r.id
     AND dp.is_current = true
     AND dp.review_status = 'approved'
    JOIN public.ambulance_photos ap
      ON ap.ambulance_id = a.id
     AND ap.rider_id = r.id
     AND ap.is_current = true
     AND ap.review_status = 'approved'
    LEFT JOIN feedback_agg fa ON fa.rider_id = r.id
    WHERE dr.request_id = v_req.id
      AND dr.status = 'accepted'
      AND public.is_driver_v2_profile_eligible(dr.rider_id, true)
      AND (p_category IS NULL OR a.category = p_category)
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'response_id', ec.response_id,
        'driver_name', ec.driver_name,
        'driver_portrait_storage_path', ec.driver_portrait_storage_path,
        'ambulance_photo_storage_path', ec.ambulance_photo_storage_path,
        'verified', ec.verified,
        'category', ec.category,
        'facilities', to_jsonb(ec.facilities),
        'average_rating', ec.average_rating,
        'review_count', ec.review_count,
        'rate_paise_per_km', ec.rate_paise_per_km,
        'estimated_fare_paise', ec.estimated_fare_paise,
        'accepted_at', ec.accepted_at,
        'expires_at', ec.expires_at
      )
      ORDER BY
        CASE WHEN v_sort = 'fare_asc' THEN ec.estimated_fare_paise END ASC,
        CASE WHEN v_sort = 'rating_desc' THEN ec.average_rating END DESC NULLS LAST,
        CASE WHEN v_sort = 'rating_desc' THEN ec.review_count END DESC,
        ec.accepted_at ASC,
        ec.response_id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM eligible_cards ec;

  RETURN jsonb_build_object(
    'request_id', v_req.id,
    'request_status', v_req.status,
    'distance_metres', v_req.distance_metres,
    'expires_at', v_req.expires_at,
    'items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_request_responses(uuid, public.ambulance_category, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_request_responses(uuid, public.ambulance_category, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.get_ambulance_profile(p_response_id)
--    Owner-scoped detail projection for a single currently eligible accepted
--    response. Never exposes contact details, KYC files, calendar, or GPS.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_ambulance_profile(
  p_response_id uuid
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
  v_user_id uuid;
  v_now timestamptz := now();
  v_resp public.driver_responses%ROWTYPE;
  v_req public.ambulance_requests%ROWTYPE;
  v_card jsonb;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_user_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_response_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Response ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_resp
  FROM public.driver_responses dr
  WHERE dr.id = p_response_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Driver response not found.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.ambulance_requests ar
  WHERE ar.id = v_resp.request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Parent ambulance request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_service_role AND v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the request owner can view this ambulance profile.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status = 'expired'
     OR (v_req.status = 'collecting' AND v_req.expires_at <= v_now)
  THEN
    RAISE EXCEPTION '[REQUEST_EXPIRED] Ambulance request has expired.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status IN ('confirmed', 'cancelled', 'no_drivers_available') THEN
    RAISE EXCEPTION '[REQUEST_CLOSED] Ambulance request is already closed (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.status <> 'collecting' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Ambulance request is not collecting responses (%).', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_resp.status <> 'accepted' THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver response is not available for selection (%).', v_resp.status
      USING ERRCODE = 'P0001';
  END IF;

  WITH feedback_agg AS (
    SELECT
      rf.rider_id,
      round(avg(rf.rating)::numeric, 2)::double precision AS average_rating,
      count(*)::integer AS review_count
    FROM public.ride_feedback rf
    JOIN public.bookings b ON b.id = rf.booking_id
    WHERE rf.rider_id = v_resp.rider_id
      AND b.status::text = 'completed'
    GROUP BY rf.rider_id
  )
  SELECT jsonb_build_object(
    'response_id', dr.id,
    'request_id', v_req.id,
    'driver_name', COALESCE(NULLIF(trim(p.full_name), ''), 'Verified Driver'),
    'driver_portrait_storage_path', dp.storage_path,
    'ambulance_photo_storage_path', ap.storage_path,
    'verified', true,
    'category', a.category,
    'ambulance_model', a.model,
    'facilities', COALESCE(
      (
        SELECT to_jsonb(array_agg(af.label ORDER BY af.label ASC, af.id ASC))
        FROM public.ambulance_facility_assignments afa
        JOIN public.ambulance_facilities af ON af.id = afa.facility_id
        WHERE afa.ambulance_id = a.id
          AND afa.verification_status = 'verified'
          AND af.is_active = true
      ),
      '[]'::jsonb
    ),
    'average_rating', fa.average_rating,
    'review_count', COALESCE(fa.review_count, 0)::integer,
    'rate_paise_per_km', dr.rate_paise_per_km,
    'estimated_fare_paise', dr.estimated_fare_paise,
    'distance_metres', v_req.distance_metres,
    'accepted_at', dr.responded_at,
    'expires_at', v_req.expires_at
  )
  INTO v_card
  FROM public.driver_responses dr
  JOIN public.riders r ON r.id = dr.rider_id
  JOIN public.profiles p ON p.id = r.user_id
  JOIN public.ambulances a
    ON a.id = dr.ambulance_id
   AND a.rider_id = r.id
   AND a.is_primary = true
   AND a.review_status = 'approved'
  JOIN public.driver_portraits dp
    ON dp.id = r.approved_portrait_id
   AND dp.rider_id = r.id
   AND dp.is_current = true
   AND dp.review_status = 'approved'
  JOIN public.ambulance_photos ap
    ON ap.ambulance_id = a.id
   AND ap.rider_id = r.id
   AND ap.is_current = true
   AND ap.review_status = 'approved'
  LEFT JOIN feedback_agg fa ON fa.rider_id = r.id
  WHERE dr.id = v_resp.id
    AND dr.status = 'accepted'
    AND public.is_driver_v2_profile_eligible(dr.rider_id, true);

  IF v_card IS NULL THEN
    RAISE EXCEPTION '[RESPONSE_UNAVAILABLE] Driver or vehicle is no longer eligible for this request.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN v_card;
END;
$$;

REVOKE ALL ON FUNCTION public.get_ambulance_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ambulance_profile(uuid) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 16 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
