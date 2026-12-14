-- ============================================================================
-- Phase 10, Migration 1: Admin Operational Analytics & Audited Service Settings
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_get_dashboard_stats(p_from_date, p_to_date)
--    Returns operational metrics across bookings (with IST daily series),
--    riders, finances, blood donors/requests, and support/feedback queues.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats(
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL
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
  v_from timestamptz;
  v_to timestamptz;
  v_stale_seconds integer := 60;

  -- Bookings
  v_b_total integer := 0;
  v_b_active_now integer := 0;
  v_b_completed integer := 0;
  v_b_cancelled_user integer := 0;
  v_b_cancelled_rider integer := 0;
  v_b_cancelled_admin integer := 0;
  v_b_no_rider integer := 0;
  v_b_expired integer := 0;
  v_b_cash_completed integer := 0;
  v_b_online_completed integer := 0;
  v_b_flagged_mismatch integer := 0;
  v_b_unresolved_disputes integer := 0;
  v_b_daily_series jsonb := '[]'::jsonb;

  -- Riders
  v_r_total integer := 0;
  v_r_approved integer := 0;
  v_r_pending_apps integer := 0;
  v_r_suspended integer := 0;
  v_r_online_now integer := 0;
  v_r_online_fresh integer := 0;
  v_r_dues_blocked integer := 0;
  v_r_total_due bigint := 0;
  v_r_total_payable bigint := 0;

  -- Finance
  v_f_online_count integer := 0;
  v_f_online_gross bigint := 0;
  v_f_online_comm bigint := 0;
  v_f_cash_comm bigint := 0;
  v_f_sett_count integer := 0;
  v_f_sett_paise bigint := 0;
  v_f_don_count integer := 0;
  v_f_don_80g_count integer := 0;
  v_f_don_non80g_count integer := 0;
  v_f_don_total_paise bigint := 0;

  -- Blood
  v_bl_total_donors integer := 0;
  v_bl_available_donors integer := 0;
  v_bl_verified_donors integer := 0;
  v_bl_by_group jsonb := '{}'::jsonb;
  v_bl_req_total integer := 0;
  v_bl_req_open integer := 0;
  v_bl_req_in_progress integer := 0;
  v_bl_req_fulfilled integer := 0;
  v_bl_req_broadcasted integer := 0;

  -- Support
  v_s_complaints_open integer := 0;
  v_s_complaints_in_review integer := 0;
  v_s_complaints_resolved integer := 0;
  v_s_enquiries_open integer := 0;
  v_s_feedback_count integer := 0;
  v_s_avg_rating numeric := NULL;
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

  v_to := COALESCE(p_to_date, now());
  v_from := COALESCE(p_from_date, v_to - interval '30 days');

  IF v_from > v_to THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] p_from_date must be less than or equal to p_to_date.'
      USING ERRCODE = 'P0001';
  END IF;

  IF (v_to - v_from) > interval '366 days' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Date range cannot exceed 366 days.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(location_stale_seconds, 60)
  INTO v_stale_seconds
  FROM public.service_settings
  WHERE id = 1;

  v_stale_seconds := COALESCE(v_stale_seconds, 60);

  -- Bookings: range-scoped metrics
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'completed')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_user')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_rider')::integer,
    count(*) FILTER (WHERE status = 'cancelled_by_admin')::integer,
    count(*) FILTER (WHERE status = 'no_rider_available')::integer,
    count(*) FILTER (WHERE status = 'expired')::integer,
    count(*) FILTER (WHERE status = 'completed' AND payment_method = 'cash')::integer,
    count(*) FILTER (WHERE status = 'completed' AND payment_method = 'online')::integer,
    count(*) FILTER (WHERE fare_mismatch = true)::integer
  INTO
    v_b_total,
    v_b_completed,
    v_b_cancelled_user,
    v_b_cancelled_rider,
    v_b_cancelled_admin,
    v_b_no_rider,
    v_b_expired,
    v_b_cash_completed,
    v_b_online_completed,
    v_b_flagged_mismatch
  FROM public.bookings
  WHERE created_at >= v_from
    AND created_at <= v_to;

  -- Bookings: live operational snapshot counters
  SELECT
    count(*) FILTER (
      WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')
    )::integer,
    count(*) FILTER (
      WHERE fare_dispute_status IN ('flagged', 'under_review')
    )::integer
  INTO v_b_active_now, v_b_unresolved_disputes
  FROM public.bookings;

  -- Bookings: IST daily series
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(d.ist_date, 'YYYY-MM-DD'),
        'total', d.total,
        'completed', d.completed,
        'cancelled', d.cancelled
      )
      ORDER BY d.ist_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_b_daily_series
  FROM (
    SELECT
      (b.created_at AT TIME ZONE 'Asia/Kolkata')::date AS ist_date,
      count(*)::integer AS total,
      count(*) FILTER (WHERE b.status = 'completed')::integer AS completed,
      count(*) FILTER (
        WHERE b.status IN ('cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin')
      )::integer AS cancelled
    FROM public.bookings b
    WHERE b.created_at >= v_from
      AND b.created_at <= v_to
    GROUP BY (b.created_at AT TIME ZONE 'Asia/Kolkata')::date
  ) d;

  -- Riders: point-in-time snapshot
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE approval_status = 'approved')::integer,
    count(*) FILTER (WHERE approval_status = 'suspended')::integer,
    count(*) FILTER (WHERE is_online = true)::integer,
    count(*) FILTER (WHERE is_dues_blocked = true)::integer,
    COALESCE(sum(commission_due_paise), 0)::bigint,
    COALESCE(sum(online_earnings_payable_paise), 0)::bigint
  INTO
    v_r_total,
    v_r_approved,
    v_r_suspended,
    v_r_online_now,
    v_r_dues_blocked,
    v_r_total_due,
    v_r_total_payable
  FROM public.riders;

  SELECT count(*)::integer
  INTO v_r_pending_apps
  FROM public.rider_applications
  WHERE status = 'pending';

  SELECT count(*)::integer
  INTO v_r_online_fresh
  FROM public.riders r
  JOIN public.rider_locations rl ON rl.rider_id = r.id
  WHERE r.is_online = true
    AND rl.updated_at >= now() - make_interval(secs => v_stale_seconds);

  -- Finance: online rides captured in range
  SELECT
    count(*)::integer,
    COALESCE(sum(gross_amount_paise), 0)::bigint,
    COALESCE(sum(commission_amount_paise), 0)::bigint
  INTO
    v_f_online_count,
    v_f_online_gross,
    v_f_online_comm
  FROM public.ride_payments
  WHERE status = 'captured'
    AND COALESCE(paid_at, created_at) >= v_from
    AND COALESCE(paid_at, created_at) <= v_to;

  -- Finance: cash ride commission accrued in range
  SELECT COALESCE(sum(commission_amount_paise), 0)::bigint
  INTO v_f_cash_comm
  FROM public.bookings
  WHERE payment_method = 'cash'
    AND status = 'completed'
    AND COALESCE(completed_at, created_at) >= v_from
    AND COALESCE(completed_at, created_at) <= v_to;

  -- Finance: commission settlements captured in range
  SELECT
    count(*)::integer,
    COALESCE(sum(amount_paise), 0)::bigint
  INTO v_f_sett_count, v_f_sett_paise
  FROM public.rider_commission_settlements
  WHERE status = 'captured'
    AND COALESCE(paid_at, created_at) >= v_from
    AND COALESCE(paid_at, created_at) <= v_to;

  -- Finance: donations captured in range
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE requires_80g = true)::integer,
    count(*) FILTER (WHERE requires_80g = false)::integer,
    COALESCE(sum(amount_paise), 0)::bigint
  INTO
    v_f_don_count,
    v_f_don_80g_count,
    v_f_don_non80g_count,
    v_f_don_total_paise
  FROM public.donations
  WHERE status = 'captured'
    AND COALESCE(captured_at, created_at) >= v_from
    AND COALESCE(captured_at, created_at) <= v_to;

  -- Blood donors: point-in-time snapshot
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE is_available = true)::integer,
    count(*) FILTER (WHERE is_verified = true)::integer
  INTO v_bl_total_donors, v_bl_available_donors, v_bl_verified_donors
  FROM public.blood_donors;

  SELECT COALESCE(jsonb_object_agg(g.bg, g.cnt), '{}'::jsonb)
  INTO v_bl_by_group
  FROM (
    SELECT blood_group::text AS bg, count(*)::integer AS cnt
    FROM public.blood_donors
    GROUP BY blood_group
  ) g;

  -- Blood requests: range-scoped
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE status = 'open')::integer,
    count(*) FILTER (WHERE status = 'in_progress')::integer,
    count(*) FILTER (WHERE status = 'fulfilled')::integer,
    count(*) FILTER (WHERE broadcast_sent_at IS NOT NULL)::integer
  INTO
    v_bl_req_total,
    v_bl_req_open,
    v_bl_req_in_progress,
    v_bl_req_fulfilled,
    v_bl_req_broadcasted
  FROM public.blood_requests
  WHERE created_at >= v_from
    AND created_at <= v_to;

  -- Support: snapshot for complaints & enquiries, range-scoped for feedback
  SELECT
    count(*) FILTER (WHERE status = 'open')::integer,
    count(*) FILTER (WHERE status = 'in_review')::integer,
    count(*) FILTER (WHERE status = 'resolved')::integer
  INTO
    v_s_complaints_open,
    v_s_complaints_in_review,
    v_s_complaints_resolved
  FROM public.complaints;

  SELECT count(*) FILTER (WHERE status = 'open')::integer
  INTO v_s_enquiries_open
  FROM public.contact_enquiries;

  SELECT
    count(*)::integer,
    CASE WHEN count(*) = 0 THEN NULL ELSE round(avg(rating)::numeric, 2) END
  INTO v_s_feedback_count, v_s_avg_rating
  FROM public.ride_feedback
  WHERE created_at >= v_from
    AND created_at <= v_to;

  RETURN jsonb_build_object(
    'range', jsonb_build_object(
      'from_date', v_from,
      'to_date', v_to
    ),
    'bookings', jsonb_build_object(
      'total', v_b_total,
      'active_now', v_b_active_now,
      'completed', v_b_completed,
      'cancelled_by_user', v_b_cancelled_user,
      'cancelled_by_rider', v_b_cancelled_rider,
      'cancelled_by_admin', v_b_cancelled_admin,
      'no_rider_available', v_b_no_rider,
      'expired', v_b_expired,
      'cash_completed', v_b_cash_completed,
      'online_completed', v_b_online_completed,
      'flagged_fare_mismatches', v_b_flagged_mismatch,
      'unresolved_fare_disputes', v_b_unresolved_disputes,
      'daily_series', v_b_daily_series
    ),
    'riders', jsonb_build_object(
      'total', v_r_total,
      'approved', v_r_approved,
      'pending_applications', v_r_pending_apps,
      'suspended', v_r_suspended,
      'online_now', v_r_online_now,
      'online_with_fresh_location', v_r_online_fresh,
      'dues_blocked', v_r_dues_blocked,
      'total_commission_due_paise', v_r_total_due,
      'total_online_earnings_payable_paise', v_r_total_payable
    ),
    'finance', jsonb_build_object(
      'online_rides_captured_count', v_f_online_count,
      'online_rides_gross_paise', v_f_online_gross,
      'online_rides_commission_paise', v_f_online_comm,
      'cash_rides_commission_accrued_paise', v_f_cash_comm,
      'commission_settlements_captured_count', v_f_sett_count,
      'commission_settlements_captured_paise', v_f_sett_paise,
      'donations_captured_count', v_f_don_count,
      'donations_80g_count', v_f_don_80g_count,
      'donations_non_80g_count', v_f_don_non80g_count,
      'donations_total_paise', v_f_don_total_paise
    ),
    'blood', jsonb_build_object(
      'total_donors', v_bl_total_donors,
      'available_donors', v_bl_available_donors,
      'verified_donors', v_bl_verified_donors,
      'donors_by_blood_group', v_bl_by_group,
      'requests_total', v_bl_req_total,
      'requests_open', v_bl_req_open,
      'requests_in_progress', v_bl_req_in_progress,
      'requests_fulfilled', v_bl_req_fulfilled,
      'requests_emergency_broadcasted', v_bl_req_broadcasted
    ),
    'support', jsonb_build_object(
      'complaints_open', v_s_complaints_open,
      'complaints_in_review', v_s_complaints_in_review,
      'complaints_resolved', v_s_complaints_resolved,
      'contact_enquiries_open', v_s_enquiries_open,
      'total_feedback_count', v_s_feedback_count,
      'average_ride_rating', v_s_avg_rating
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_dashboard_stats(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_stats(timestamptz, timestamptz) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_update_service_settings(p_payload jsonb)
--    Validates strict key allowlist, bounds, and cross-field invariants;
--    synchronizes riders.is_dues_blocked when max_unpaid_cash_rides changes;
--    records immutable audit log on change.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_service_settings(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
  v_is_service_role boolean;
  v_actor_id uuid;
  v_actor_role text;
  v_allowed_keys text[] := ARRAY[
    'city_name',
    'service_radius_meters',
    'initial_matching_radius_meters',
    'max_matching_radius_meters',
    'offer_batch_size',
    'max_offer_waves',
    'offer_timeout_seconds',
    'location_stale_seconds',
    'idle_location_interval_seconds',
    'active_ride_location_interval_seconds',
    'emergency_phone',
    'commission_rate_bps',
    'max_unpaid_cash_rides',
    'per_km_rate_paise',
    'base_fare_paise',
    'minimum_fare_paise',
    'road_distance_multiplier',
    'donation_preset_amounts_paise',
    'ngo_80g_registration_number',
    'ngo_pan',
    'auto_broadcast_blood_requests'
  ];
  v_unknown_keys text[];
  v_before public.service_settings%ROWTYPE;
  v_after public.service_settings%ROWTYPE;

  -- Parsed candidate values
  v_city_name text;
  v_service_radius_meters integer;
  v_initial_matching_radius_meters integer;
  v_max_matching_radius_meters integer;
  v_offer_batch_size smallint;
  v_max_offer_waves smallint;
  v_offer_timeout_seconds integer;
  v_location_stale_seconds integer;
  v_idle_location_interval_seconds integer;
  v_active_ride_location_interval_seconds integer;
  v_emergency_phone text;
  v_commission_rate_bps integer;
  v_max_unpaid_cash_rides smallint;
  v_per_km_rate_paise integer;
  v_base_fare_paise integer;
  v_minimum_fare_paise integer;
  v_road_distance_multiplier real;
  v_donation_preset_amounts_paise integer[];
  v_ngo_80g_registration_number text;
  v_ngo_pan text;
  v_auto_broadcast_blood_requests boolean;

  -- Temp parse helpers
  v_elem jsonb;
  v_num numeric;
  v_int integer;
  v_tmp_text text;
  v_reblocked_count integer := 0;
  v_unblocked_count integer := 0;
  v_before_snapshot jsonb;
  v_after_snapshot jsonb;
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
    v_actor_role := 'admin';
  ELSE
    v_actor_role := CASE WHEN v_actor_id IS NULL THEN 'service_role' ELSE 'admin' END;
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Payload must be a non-empty JSON object.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p_payload)) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] At least one service setting field must be provided.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg(k ORDER BY k)
  INTO v_unknown_keys
  FROM jsonb_object_keys(p_payload) AS k
  WHERE NOT (k = ANY (v_allowed_keys));

  IF v_unknown_keys IS NOT NULL AND array_length(v_unknown_keys, 1) > 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Unknown service setting key(s): %', array_to_string(v_unknown_keys, ', ')
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_before
  FROM public.service_settings
  WHERE id = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings row is not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Initialize from existing row
  v_city_name := v_before.city_name;
  v_service_radius_meters := v_before.service_radius_meters;
  v_initial_matching_radius_meters := v_before.initial_matching_radius_meters;
  v_max_matching_radius_meters := v_before.max_matching_radius_meters;
  v_offer_batch_size := v_before.offer_batch_size;
  v_max_offer_waves := v_before.max_offer_waves;
  v_offer_timeout_seconds := v_before.offer_timeout_seconds;
  v_location_stale_seconds := v_before.location_stale_seconds;
  v_idle_location_interval_seconds := v_before.idle_location_interval_seconds;
  v_active_ride_location_interval_seconds := v_before.active_ride_location_interval_seconds;
  v_emergency_phone := v_before.emergency_phone;
  v_commission_rate_bps := v_before.commission_rate_bps;
  v_max_unpaid_cash_rides := v_before.max_unpaid_cash_rides;
  v_per_km_rate_paise := v_before.per_km_rate_paise;
  v_base_fare_paise := v_before.base_fare_paise;
  v_minimum_fare_paise := v_before.minimum_fare_paise;
  v_road_distance_multiplier := v_before.road_distance_multiplier;
  v_donation_preset_amounts_paise := v_before.donation_preset_amounts_paise;
  v_ngo_80g_registration_number := v_before.ngo_80g_registration_number;
  v_ngo_pan := v_before.ngo_pan;
  v_auto_broadcast_blood_requests := v_before.auto_broadcast_blood_requests;

  -- Parse & validate provided keys
  IF p_payload ? 'city_name' THEN
    IF jsonb_typeof(p_payload -> 'city_name') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] city_name must be a string.' USING ERRCODE = 'P0001';
    END IF;
    v_city_name := trim(p_payload ->> 'city_name');
    IF length(v_city_name) < 2 OR length(v_city_name) > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] city_name must be between 2 and 100 characters.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'service_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'service_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] service_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'service_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1000 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] service_radius_meters must be an integer between 1000 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_service_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'initial_matching_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'initial_matching_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'initial_matching_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 500 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters must be an integer between 500 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_initial_matching_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'max_matching_radius_meters' THEN
    IF jsonb_typeof(p_payload -> 'max_matching_radius_meters') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_matching_radius_meters')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 500 OR v_num > 200000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters must be an integer between 500 and 200000.' USING ERRCODE = 'P0001';
    END IF;
    v_max_matching_radius_meters := v_num::integer;
  END IF;

  IF p_payload ? 'offer_batch_size' THEN
    IF jsonb_typeof(p_payload -> 'offer_batch_size') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_batch_size must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'offer_batch_size')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 20 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_batch_size must be an integer between 1 and 20.' USING ERRCODE = 'P0001';
    END IF;
    v_offer_batch_size := v_num::smallint;
  END IF;

  IF p_payload ? 'max_offer_waves' THEN
    IF jsonb_typeof(p_payload -> 'max_offer_waves') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_offer_waves must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_offer_waves')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 10 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_offer_waves must be an integer between 1 and 10.' USING ERRCODE = 'P0001';
    END IF;
    v_max_offer_waves := v_num::smallint;
  END IF;

  IF p_payload ? 'offer_timeout_seconds' THEN
    IF jsonb_typeof(p_payload -> 'offer_timeout_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_timeout_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'offer_timeout_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 15 OR v_num > 300 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] offer_timeout_seconds must be an integer between 15 and 300.' USING ERRCODE = 'P0001';
    END IF;
    v_offer_timeout_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'location_stale_seconds' THEN
    IF jsonb_typeof(p_payload -> 'location_stale_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] location_stale_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'location_stale_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 20 OR v_num > 300 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] location_stale_seconds must be an integer between 20 and 300.' USING ERRCODE = 'P0001';
    END IF;
    v_location_stale_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'idle_location_interval_seconds' THEN
    IF jsonb_typeof(p_payload -> 'idle_location_interval_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] idle_location_interval_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'idle_location_interval_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 5 OR v_num > 120 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] idle_location_interval_seconds must be an integer between 5 and 120.' USING ERRCODE = 'P0001';
    END IF;
    v_idle_location_interval_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'active_ride_location_interval_seconds' THEN
    IF jsonb_typeof(p_payload -> 'active_ride_location_interval_seconds') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'active_ride_location_interval_seconds')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 3 OR v_num > 60 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds must be an integer between 3 and 60.' USING ERRCODE = 'P0001';
    END IF;
    v_active_ride_location_interval_seconds := v_num::integer;
  END IF;

  IF p_payload ? 'emergency_phone' THEN
    IF jsonb_typeof(p_payload -> 'emergency_phone') <> 'string' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] emergency_phone must be an E.164 string.' USING ERRCODE = 'P0001';
    END IF;
    v_emergency_phone := trim(p_payload ->> 'emergency_phone');
    IF v_emergency_phone !~ '^\+[1-9]\d{7,14}$' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] emergency_phone must be in valid E.164 format.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'commission_rate_bps' THEN
    IF jsonb_typeof(p_payload -> 'commission_rate_bps') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] commission_rate_bps must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'commission_rate_bps')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 5000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] commission_rate_bps must be an integer between 0 and 5000.' USING ERRCODE = 'P0001';
    END IF;
    v_commission_rate_bps := v_num::integer;
  END IF;

  IF p_payload ? 'max_unpaid_cash_rides' THEN
    IF jsonb_typeof(p_payload -> 'max_unpaid_cash_rides') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_unpaid_cash_rides must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'max_unpaid_cash_rides')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 1 OR v_num > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] max_unpaid_cash_rides must be an integer between 1 and 100.' USING ERRCODE = 'P0001';
    END IF;
    v_max_unpaid_cash_rides := v_num::smallint;
  END IF;

  IF p_payload ? 'per_km_rate_paise' THEN
    IF jsonb_typeof(p_payload -> 'per_km_rate_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] per_km_rate_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'per_km_rate_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] per_km_rate_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_per_km_rate_paise := v_num::integer;
  END IF;

  IF p_payload ? 'base_fare_paise' THEN
    IF jsonb_typeof(p_payload -> 'base_fare_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] base_fare_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'base_fare_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] base_fare_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_base_fare_paise := v_num::integer;
  END IF;

  IF p_payload ? 'minimum_fare_paise' THEN
    IF jsonb_typeof(p_payload -> 'minimum_fare_paise') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] minimum_fare_paise must be an integer.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'minimum_fare_paise')::numeric;
    IF v_num <> trunc(v_num) OR v_num < 0 OR v_num > 1000000 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] minimum_fare_paise must be an integer between 0 and 1000000.' USING ERRCODE = 'P0001';
    END IF;
    v_minimum_fare_paise := v_num::integer;
  END IF;

  IF p_payload ? 'road_distance_multiplier' THEN
    IF jsonb_typeof(p_payload -> 'road_distance_multiplier') <> 'number' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] road_distance_multiplier must be a number.' USING ERRCODE = 'P0001';
    END IF;
    v_num := (p_payload ->> 'road_distance_multiplier')::numeric;
    IF v_num < 1.0 OR v_num > 3.0 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] road_distance_multiplier must be between 1.0 and 3.0.' USING ERRCODE = 'P0001';
    END IF;
    v_road_distance_multiplier := v_num::real;
  END IF;

  IF p_payload ? 'donation_preset_amounts_paise' THEN
    IF jsonb_typeof(p_payload -> 'donation_preset_amounts_paise') <> 'array' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] donation_preset_amounts_paise must be a JSON array.' USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_array_length(p_payload -> 'donation_preset_amounts_paise') < 1
       OR jsonb_array_length(p_payload -> 'donation_preset_amounts_paise') > 10
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] donation_preset_amounts_paise must contain between 1 and 10 amounts.' USING ERRCODE = 'P0001';
    END IF;

    v_donation_preset_amounts_paise := ARRAY[]::integer[];
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_payload -> 'donation_preset_amounts_paise') LOOP
      IF jsonb_typeof(v_elem) <> 'number' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Every preset donation amount must be an integer.' USING ERRCODE = 'P0001';
      END IF;
      v_num := (v_elem #>> '{}')::numeric;
      IF v_num <> trunc(v_num) OR v_num < 100 OR v_num > 100000000 THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] Each preset donation amount must be an integer between 100 and 100000000 paise.' USING ERRCODE = 'P0001';
      END IF;
      v_int := v_num::integer;
      v_donation_preset_amounts_paise := array_append(v_donation_preset_amounts_paise, v_int);
    END LOOP;
  END IF;

  IF p_payload ? 'ngo_80g_registration_number' THEN
    IF jsonb_typeof(p_payload -> 'ngo_80g_registration_number') = 'null' THEN
      v_ngo_80g_registration_number := NULL;
    ELSIF jsonb_typeof(p_payload -> 'ngo_80g_registration_number') = 'string' THEN
      v_tmp_text := NULLIF(trim(p_payload ->> 'ngo_80g_registration_number'), '');
      IF v_tmp_text IS NOT NULL AND length(v_tmp_text) > 100 THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] ngo_80g_registration_number must be 100 characters or fewer.' USING ERRCODE = 'P0001';
      END IF;
      v_ngo_80g_registration_number := v_tmp_text;
    ELSE
      RAISE EXCEPTION '[VALIDATION_ERROR] ngo_80g_registration_number must be a string or null.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'ngo_pan' THEN
    IF jsonb_typeof(p_payload -> 'ngo_pan') = 'null' THEN
      v_ngo_pan := NULL;
    ELSIF jsonb_typeof(p_payload -> 'ngo_pan') = 'string' THEN
      v_tmp_text := NULLIF(upper(trim(p_payload ->> 'ngo_pan')), '');
      IF v_tmp_text IS NOT NULL AND v_tmp_text !~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$' THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] ngo_pan must be a valid 10-character Indian PAN.' USING ERRCODE = 'P0001';
      END IF;
      v_ngo_pan := v_tmp_text;
    ELSE
      RAISE EXCEPTION '[VALIDATION_ERROR] ngo_pan must be a string or null.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_payload ? 'auto_broadcast_blood_requests' THEN
    IF jsonb_typeof(p_payload -> 'auto_broadcast_blood_requests') <> 'boolean' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] auto_broadcast_blood_requests must be a boolean.' USING ERRCODE = 'P0001';
    END IF;
    v_auto_broadcast_blood_requests := (p_payload ->> 'auto_broadcast_blood_requests')::boolean;
  END IF;

  -- Cross-field invariants checked against merged values
  IF v_initial_matching_radius_meters > v_max_matching_radius_meters THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] initial_matching_radius_meters cannot exceed max_matching_radius_meters.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_max_matching_radius_meters > v_service_radius_meters THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] max_matching_radius_meters cannot exceed service_radius_meters.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_active_ride_location_interval_seconds > v_idle_location_interval_seconds THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] active_ride_location_interval_seconds cannot exceed idle_location_interval_seconds.'
      USING ERRCODE = 'P0001';
  END IF;

  -- No-op check
  IF v_city_name IS NOT DISTINCT FROM v_before.city_name
     AND v_service_radius_meters IS NOT DISTINCT FROM v_before.service_radius_meters
     AND v_initial_matching_radius_meters IS NOT DISTINCT FROM v_before.initial_matching_radius_meters
     AND v_max_matching_radius_meters IS NOT DISTINCT FROM v_before.max_matching_radius_meters
     AND v_offer_batch_size IS NOT DISTINCT FROM v_before.offer_batch_size
     AND v_max_offer_waves IS NOT DISTINCT FROM v_before.max_offer_waves
     AND v_offer_timeout_seconds IS NOT DISTINCT FROM v_before.offer_timeout_seconds
     AND v_location_stale_seconds IS NOT DISTINCT FROM v_before.location_stale_seconds
     AND v_idle_location_interval_seconds IS NOT DISTINCT FROM v_before.idle_location_interval_seconds
     AND v_active_ride_location_interval_seconds IS NOT DISTINCT FROM v_before.active_ride_location_interval_seconds
     AND v_emergency_phone IS NOT DISTINCT FROM v_before.emergency_phone
     AND v_commission_rate_bps IS NOT DISTINCT FROM v_before.commission_rate_bps
     AND v_max_unpaid_cash_rides IS NOT DISTINCT FROM v_before.max_unpaid_cash_rides
     AND v_per_km_rate_paise IS NOT DISTINCT FROM v_before.per_km_rate_paise
     AND v_base_fare_paise IS NOT DISTINCT FROM v_before.base_fare_paise
     AND v_minimum_fare_paise IS NOT DISTINCT FROM v_before.minimum_fare_paise
     AND v_road_distance_multiplier IS NOT DISTINCT FROM v_before.road_distance_multiplier
     AND v_donation_preset_amounts_paise IS NOT DISTINCT FROM v_before.donation_preset_amounts_paise
     AND v_ngo_80g_registration_number IS NOT DISTINCT FROM v_before.ngo_80g_registration_number
     AND v_ngo_pan IS NOT DISTINCT FROM v_before.ngo_pan
     AND v_auto_broadcast_blood_requests IS NOT DISTINCT FROM v_before.auto_broadcast_blood_requests
  THEN
    RETURN jsonb_build_object(
      'settings', to_jsonb(v_before),
      'updated', false,
      'riders_reblocked_count', 0,
      'riders_unblocked_count', 0
    );
  END IF;

  UPDATE public.service_settings
  SET
    city_name = v_city_name,
    service_radius_meters = v_service_radius_meters,
    initial_matching_radius_meters = v_initial_matching_radius_meters,
    max_matching_radius_meters = v_max_matching_radius_meters,
    offer_batch_size = v_offer_batch_size,
    max_offer_waves = v_max_offer_waves,
    offer_timeout_seconds = v_offer_timeout_seconds,
    location_stale_seconds = v_location_stale_seconds,
    idle_location_interval_seconds = v_idle_location_interval_seconds,
    active_ride_location_interval_seconds = v_active_ride_location_interval_seconds,
    emergency_phone = v_emergency_phone,
    commission_rate_bps = v_commission_rate_bps,
    max_unpaid_cash_rides = v_max_unpaid_cash_rides,
    per_km_rate_paise = v_per_km_rate_paise,
    base_fare_paise = v_base_fare_paise,
    minimum_fare_paise = v_minimum_fare_paise,
    road_distance_multiplier = v_road_distance_multiplier,
    donation_preset_amounts_paise = v_donation_preset_amounts_paise,
    ngo_80g_registration_number = v_ngo_80g_registration_number,
    ngo_pan = v_ngo_pan,
    auto_broadcast_blood_requests = v_auto_broadcast_blood_requests,
    updated_by = v_actor_id,
    updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_after;

  -- Synchronize rider dues blocks immediately when max_unpaid_cash_rides changes
  IF v_after.max_unpaid_cash_rides IS DISTINCT FROM v_before.max_unpaid_cash_rides THEN
    PERFORM set_config('app.bypass_column_guard', 'on', true);

    WITH reblocked AS (
      UPDATE public.riders
      SET
        is_dues_blocked = true,
        is_online = false
      WHERE is_dues_blocked = false
        AND unpaid_cash_rides_count >= v_after.max_unpaid_cash_rides
        AND commission_due_paise > 0
      RETURNING id
    )
    SELECT count(*)::integer INTO v_reblocked_count FROM reblocked;

    WITH unblocked AS (
      UPDATE public.riders
      SET
        is_dues_blocked = false
      WHERE is_dues_blocked = true
        AND (
          unpaid_cash_rides_count < v_after.max_unpaid_cash_rides
          OR commission_due_paise = 0
        )
      RETURNING id
    )
    SELECT count(*)::integer INTO v_unblocked_count FROM unblocked;

    PERFORM set_config('app.bypass_column_guard', 'off', true);
  END IF;

  v_before_snapshot := jsonb_build_object(
    'city_name', v_before.city_name,
    'service_radius_meters', v_before.service_radius_meters,
    'initial_matching_radius_meters', v_before.initial_matching_radius_meters,
    'max_matching_radius_meters', v_before.max_matching_radius_meters,
    'offer_batch_size', v_before.offer_batch_size,
    'max_offer_waves', v_before.max_offer_waves,
    'offer_timeout_seconds', v_before.offer_timeout_seconds,
    'location_stale_seconds', v_before.location_stale_seconds,
    'idle_location_interval_seconds', v_before.idle_location_interval_seconds,
    'active_ride_location_interval_seconds', v_before.active_ride_location_interval_seconds,
    'emergency_phone', v_before.emergency_phone,
    'commission_rate_bps', v_before.commission_rate_bps,
    'max_unpaid_cash_rides', v_before.max_unpaid_cash_rides,
    'per_km_rate_paise', v_before.per_km_rate_paise,
    'base_fare_paise', v_before.base_fare_paise,
    'minimum_fare_paise', v_before.minimum_fare_paise,
    'road_distance_multiplier', v_before.road_distance_multiplier,
    'donation_preset_amounts_paise', v_before.donation_preset_amounts_paise,
    'ngo_80g_registration_number', v_before.ngo_80g_registration_number,
    'ngo_pan', v_before.ngo_pan,
    'auto_broadcast_blood_requests', v_before.auto_broadcast_blood_requests
  );

  v_after_snapshot := jsonb_build_object(
    'city_name', v_after.city_name,
    'service_radius_meters', v_after.service_radius_meters,
    'initial_matching_radius_meters', v_after.initial_matching_radius_meters,
    'max_matching_radius_meters', v_after.max_matching_radius_meters,
    'offer_batch_size', v_after.offer_batch_size,
    'max_offer_waves', v_after.max_offer_waves,
    'offer_timeout_seconds', v_after.offer_timeout_seconds,
    'location_stale_seconds', v_after.location_stale_seconds,
    'idle_location_interval_seconds', v_after.idle_location_interval_seconds,
    'active_ride_location_interval_seconds', v_after.active_ride_location_interval_seconds,
    'emergency_phone', v_after.emergency_phone,
    'commission_rate_bps', v_after.commission_rate_bps,
    'max_unpaid_cash_rides', v_after.max_unpaid_cash_rides,
    'per_km_rate_paise', v_after.per_km_rate_paise,
    'base_fare_paise', v_after.base_fare_paise,
    'minimum_fare_paise', v_after.minimum_fare_paise,
    'road_distance_multiplier', v_after.road_distance_multiplier,
    'donation_preset_amounts_paise', v_after.donation_preset_amounts_paise,
    'ngo_80g_registration_number', v_after.ngo_80g_registration_number,
    'ngo_pan', v_after.ngo_pan,
    'auto_broadcast_blood_requests', v_after.auto_broadcast_blood_requests,
    'riders_reblocked_count', v_reblocked_count,
    'riders_unblocked_count', v_unblocked_count
  );

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'service_settings.updated',
    p_entity_type := 'service_settings',
    p_entity_id := NULL,
    p_before_state := v_before_snapshot,
    p_after_state := v_after_snapshot,
    p_reason := 'Updated service settings via admin_update_service_settings'
  );

  RETURN jsonb_build_object(
    'settings', to_jsonb(v_after),
    'updated', true,
    'riders_reblocked_count', v_reblocked_count,
    'riders_unblocked_count', v_unblocked_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_service_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_service_settings(jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 10 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
