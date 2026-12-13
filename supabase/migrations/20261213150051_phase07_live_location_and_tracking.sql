-- ============================================================================
-- Phase 7, Migration 1: Single-Row Live Location Upsert, Privacy-Scoped
-- Active Ride Tracking & Paginated Ride History RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.upsert_rider_location(...)
--    Maintains strictly one row per rider in public.rider_locations.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upsert_rider_location(
  p_lat double precision,
  p_lng double precision,
  p_heading real DEFAULT NULL,
  p_speed_mps real DEFAULT NULL,
  p_accuracy_meters real DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider_id uuid;
  v_approval_status public.rider_approval_status;
  v_location public.rider_locations%ROWTYPE;
  v_has_active_ride boolean := false;
  v_within_service_area boolean := false;
  v_settings public.service_settings%ROWTYPE;
  v_recommended_interval integer;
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

  SELECT r.id, r.approval_status
  INTO v_rider_id, v_approval_status
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR v_approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required to publish live location.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_lat IS NULL
     OR p_lng IS NULL
     OR NOT (p_lat >= -90 AND p_lat <= 90)
     OR NOT (p_lng >= -180 AND p_lng <= 180)
     OR (p_heading IS NOT NULL AND NOT (p_heading >= 0 AND p_heading <= 360))
     OR (p_speed_mps IS NOT NULL AND NOT (p_speed_mps >= 0))
     OR (p_accuracy_meters IS NOT NULL AND NOT (p_accuracy_meters >= 0))
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Coordinates and telemetry values must be finite and within valid bounds.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.rider_locations (
    rider_id,
    location,
    latitude,
    longitude,
    heading,
    speed_mps,
    accuracy_meters,
    updated_at
  )
  VALUES (
    v_rider_id,
    extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography,
    p_lat,
    p_lng,
    p_heading,
    p_speed_mps,
    p_accuracy_meters,
    now()
  )
  ON CONFLICT (rider_id) DO UPDATE SET
    location = EXCLUDED.location,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    heading = EXCLUDED.heading,
    speed_mps = EXCLUDED.speed_mps,
    accuracy_meters = EXCLUDED.accuracy_meters,
    updated_at = now()
  RETURNING * INTO v_location;

  SELECT EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = v_rider_id
      AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  )
  INTO v_has_active_ride;

  v_within_service_area := public.is_point_in_service_area(p_lat, p_lng);

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_recommended_interval := CASE
    WHEN v_has_active_ride THEN v_settings.active_ride_location_interval_seconds
    ELSE v_settings.idle_location_interval_seconds
  END;

  RETURN jsonb_build_object(
    'rider_id', v_location.rider_id,
    'latitude', v_location.latitude,
    'longitude', v_location.longitude,
    'heading', v_location.heading,
    'speed_mps', v_location.speed_mps,
    'accuracy_meters', v_location.accuracy_meters,
    'updated_at', v_location.updated_at,
    'has_active_ride', v_has_active_ride,
    'within_service_area', v_within_service_area,
    'recommended_interval_seconds', v_recommended_interval,
    'stale_after_seconds', v_settings.location_stale_seconds
  );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_rider_location(double precision, double precision, real, real, real) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_rider_location(double precision, double precision, real, real, real) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.get_active_ride_tracking(p_booking_id)
--    Strictly scopes live rider_location to active ride states only.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_active_ride_tracking(
  p_booking_id uuid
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
  v_caller_id uuid;
  v_booking public.bookings%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_tracking_active boolean := false;
  v_assigned_rider jsonb := NULL;
  v_location public.rider_locations%ROWTYPE;
  v_rider_location jsonb := NULL;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
  v_is_service_role := (
    current_user = 'service_role'
    OR v_jwt_role = 'service_role'
  );
  v_caller_id := auth.uid();

  IF NOT v_is_service_role AND v_caller_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_booking_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_is_service_role OR public.auth_is_admin() THEN
    NULL;
  ELSIF v_booking.user_id = v_caller_id THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_booking.assigned_rider_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.riders r
    WHERE r.id = v_booking.assigned_rider_id
      AND r.user_id = v_caller_id
  ) THEN
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    RAISE EXCEPTION '[FORBIDDEN] You do not have permission to view tracking for this booking.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  v_tracking_active := (
    v_booking.assigned_rider_id IS NOT NULL
    AND v_booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  );

  IF v_booking.assigned_rider_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'rider_id', r.id,
      'full_name', p.full_name,
      'phone', p.phone,
      'avatar_url', p.avatar_url,
      'vehicle_number', r.vehicle_number,
      'vehicle_type', r.vehicle_type,
      'vehicle_model', r.vehicle_model
    )
    INTO v_assigned_rider
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.id = v_booking.assigned_rider_id;
  END IF;

  IF v_tracking_active THEN
    SELECT *
    INTO v_location
    FROM public.rider_locations rl
    WHERE rl.rider_id = v_booking.assigned_rider_id;

    IF FOUND THEN
      v_rider_location := jsonb_build_object(
        'latitude', v_location.latitude,
        'longitude', v_location.longitude,
        'heading', v_location.heading,
        'speed_mps', v_location.speed_mps,
        'accuracy_meters', v_location.accuracy_meters,
        'updated_at', v_location.updated_at,
        'is_stale', (v_location.updated_at < now() - make_interval(secs => v_settings.location_stale_seconds))
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'booking_code', v_booking.booking_code,
      'status', v_booking.status,
      'payment_method', v_booking.payment_method,
      'ride_payment_status', v_booking.ride_payment_status,
      'pickup_lat', v_booking.pickup_lat,
      'pickup_lng', v_booking.pickup_lng,
      'pickup_address', v_booking.pickup_address,
      'pickup_landmark', v_booking.pickup_landmark,
      'destination_lat', v_booking.destination_lat,
      'destination_lng', v_booking.destination_lng,
      'destination_address', v_booking.destination_address,
      'estimated_distance_meters', v_booking.estimated_distance_meters,
      'estimated_fare_paise', v_booking.estimated_fare_paise,
      'agreed_fare_paise', v_booking.agreed_fare_paise,
      'rider_reported_fare_paise', v_booking.rider_reported_fare_paise,
      'user_confirmed_fare_paise', v_booking.user_confirmed_fare_paise,
      'fare_mismatch', v_booking.fare_mismatch,
      'accepted_at', v_booking.accepted_at,
      'arrived_at', v_booking.arrived_at,
      'started_at', v_booking.started_at,
      'completed_at', v_booking.completed_at,
      'cancelled_at', v_booking.cancelled_at,
      'created_at', v_booking.created_at
    ),
    'tracking_active', v_tracking_active,
    'assigned_rider', v_assigned_rider,
    'rider_location', v_rider_location,
    'emergency_phone', v_settings.emergency_phone
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_ride_tracking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_ride_tracking(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.get_my_ride_history(p_mode, p_status, p_page, p_page_size)
--    Role-scoped paginated ride history with safe counterparty summary.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_ride_history(
  p_mode text DEFAULT 'user',
  p_status public.booking_status DEFAULT NULL,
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
  v_mode text;
  v_rider_id uuid;
  v_total integer := 0;
  v_total_pages integer := 0;
  v_items jsonb := '[]'::jsonb;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_mode := lower(trim(COALESCE(p_mode, '')));
  IF v_mode NOT IN ('user', 'rider')
     OR p_page IS NULL
     OR p_page < 1
     OR p_page_size IS NULL
     OR p_page_size < 1
     OR p_page_size > 100
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid mode or pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_mode = 'rider' THEN
    SELECT r.id
    INTO v_rider_id
    FROM public.riders r
    WHERE r.user_id = v_user_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Rider profile not found.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.bookings b
  WHERE (
      (v_mode = 'user' AND b.user_id = v_user_id)
      OR (v_mode = 'rider' AND b.assigned_rider_id = v_rider_id)
    )
    AND (p_status IS NULL OR b.status = p_status);

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  SELECT COALESCE(
    jsonb_agg(item ORDER BY created_at DESC, id DESC),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT
      b.id,
      b.created_at,
      jsonb_build_object(
        'id', b.id,
        'booking_code', b.booking_code,
        'status', b.status,
        'dispatch_mode', b.dispatch_mode,
        'payment_method', b.payment_method,
        'ride_payment_status', b.ride_payment_status,
        'pickup_address', b.pickup_address,
        'pickup_landmark', b.pickup_landmark,
        'destination_address', b.destination_address,
        'estimated_distance_meters', b.estimated_distance_meters,
        'estimated_fare_paise', b.estimated_fare_paise,
        'agreed_fare_paise', b.agreed_fare_paise,
        'rider_reported_fare_paise', b.rider_reported_fare_paise,
        'user_confirmed_fare_paise', b.user_confirmed_fare_paise,
        'commission_amount_paise', CASE WHEN v_mode = 'rider' THEN b.commission_amount_paise ELSE NULL END,
        'commission_settled', CASE WHEN v_mode = 'rider' THEN b.commission_settled ELSE NULL END,
        'fare_mismatch', b.fare_mismatch,
        'fare_dispute_status', b.fare_dispute_status,
        'accepted_at', b.accepted_at,
        'arrived_at', b.arrived_at,
        'started_at', b.started_at,
        'completed_at', b.completed_at,
        'cancelled_at', b.cancelled_at,
        'cancellation_reason', b.cancellation_reason,
        'created_at', b.created_at,
        'assigned_rider', CASE
          WHEN v_mode = 'user' AND r.id IS NOT NULL THEN jsonb_build_object(
            'rider_id', r.id,
            'full_name', rp.full_name,
            'vehicle_number', r.vehicle_number,
            'vehicle_type', r.vehicle_type,
            'vehicle_model', r.vehicle_model
          )
          ELSE NULL
        END,
        'passenger', CASE
          WHEN v_mode = 'rider' THEN jsonb_build_object(
            'user_id', up.id,
            'full_name', up.full_name,
            'patient_name', b.patient_name
          )
          ELSE NULL
        END
      ) AS item
    FROM public.bookings b
    LEFT JOIN public.riders r ON r.id = b.assigned_rider_id
    LEFT JOIN public.profiles rp ON rp.id = r.user_id
    LEFT JOIN public.profiles up ON up.id = b.user_id
    WHERE (
        (v_mode = 'user' AND b.user_id = v_user_id)
        OR (v_mode = 'rider' AND b.assigned_rider_id = v_rider_id)
      )
      AND (p_status IS NULL OR b.status = p_status)
    ORDER BY b.created_at DESC, b.id DESC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  ) sub;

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

REVOKE ALL ON FUNCTION public.get_my_ride_history(text, public.booking_status, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ride_history(text, public.booking_status, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 7 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
