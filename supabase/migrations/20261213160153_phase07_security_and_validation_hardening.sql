-- ============================================================================
-- Phase 7, Migration 4 (Forward-Only): Security, Accounting & Validation
-- Hardening for upsert_rider_location, get_my_ride_history & transition_ride_status
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden public.upsert_rider_location(...) to reject 'Infinity' and 'NaN'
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
     OR (p_speed_mps IS NOT NULL AND NOT (p_speed_mps >= 0 AND p_speed_mps < 'Infinity'::real))
     OR (p_accuracy_meters IS NOT NULL AND NOT (p_accuracy_meters >= 0 AND p_accuracy_meters < 'Infinity'::real))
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
-- 2. Harden public.get_my_ride_history(...) OFFSET arithmetic with bigint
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
    OFFSET (p_page::bigint - 1) * p_page_size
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
-- 3. Harden public.transition_ride_status(...):
--    - Authorize approved rider BEFORE acquiring FOR UPDATE on bookings (no lock/oracle)
--    - Preserve pre-existing is_dues_blocked = true across cash-ride completion
--    - Reset app.bypass_column_guard immediately after riders update
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transition_ride_status(
  p_booking_id uuid,
  p_next_status public.booking_status,
  p_rider_reported_fare_paise integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_caller_approval_status public.rider_approval_status;
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider public.riders%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_reported_fare integer;
  v_fare_mismatch boolean := false;
  v_commission_base integer := 0;
  v_commission_paise integer := 0;
  v_effective_commission_paise integer := 0;
  v_new_unpaid_rides integer := 0;
  v_new_due_paise bigint := 0;
  v_now_blocked boolean := false;
  v_commission_posted jsonb := NULL;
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

  IF p_booking_id IS NULL
     OR p_next_status IS NULL
     OR p_next_status NOT IN ('arrived_at_pickup', 'in_progress', 'completed')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID and valid next ride status (arrived_at_pickup, in_progress, completed) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Authorize caller BEFORE acquiring any FOR UPDATE row lock on bookings
  SELECT r.id, r.approval_status
  INTO v_caller_rider_id, v_caller_approval_status
  FROM public.riders r
  WHERE r.user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND OR v_caller_approval_status <> 'approved' THEN
    IF EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = p_booking_id
        AND b.user_id = v_user_id
    ) THEN
      RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can update ride status.'
        USING ERRCODE = 'P0001';
    END IF;

    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Strict global lock acquisition order: bookings -> riders
  SELECT *
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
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

  IF NOT FOUND OR v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Approved rider profile is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS DISTINCT FROM v_caller_rider_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the assigned rider can update ride status.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT (
    (v_booking.status = 'accepted' AND p_next_status = 'arrived_at_pickup')
    OR (v_booking.status = 'arrived_at_pickup' AND p_next_status = 'in_progress')
    OR (v_booking.status = 'in_progress' AND p_next_status = 'completed')
  ) THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition ride status from % to %.', v_booking.status, p_next_status
      USING ERRCODE = 'P0001';
  END IF;

  -- Intermediate transitions: arrived_at_pickup, in_progress
  IF p_next_status IN ('arrived_at_pickup', 'in_progress') THEN
    IF p_rider_reported_fare_paise IS NOT NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Reported fare can only be submitted when completing a ride.'
        USING ERRCODE = 'P0001';
    END IF;

    PERFORM set_config('app.skip_booking_status_event', 'on', true);

    UPDATE public.bookings
    SET status = p_next_status
    WHERE id = p_booking_id
    RETURNING * INTO v_updated_booking;

    PERFORM set_config('app.skip_booking_status_event', 'off', true);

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
      p_booking_id,
      'status_changed',
      v_booking.status,
      p_next_status,
      v_user_id,
      'rider',
      jsonb_build_object(
        'rider_id', v_caller_rider_id
      )
    );

    RETURN jsonb_build_object(
      'booking', to_jsonb(v_updated_booking),
      'commission_posted', NULL
    );
  END IF;

  -- Completion transition: in_progress -> completed
  IF p_rider_reported_fare_paise IS NOT NULL AND p_rider_reported_fare_paise < 0 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider reported fare cannot be negative.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'cash' AND p_rider_reported_fare_paise IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider reported fare is required to complete a cash ride.'
      USING ERRCODE = 'P0001';
  END IF;

  v_reported_fare := COALESCE(
    p_rider_reported_fare_paise,
    v_booking.agreed_fare_paise,
    v_booking.estimated_fare_paise
  );

  v_fare_mismatch := (
    v_booking.agreed_fare_paise IS NOT NULL
    AND v_reported_fare IS NOT NULL
    AND v_reported_fare <> v_booking.agreed_fare_paise
  );

  v_commission_base := COALESCE(
    v_booking.agreed_fare_paise,
    v_reported_fare,
    v_booking.estimated_fare_paise,
    0
  );
  v_commission_paise := round((v_commission_base::numeric * v_booking.commission_rate_bps_snapshot) / 10000.0)::integer;

  v_effective_commission_paise := CASE
    WHEN v_booking.payment_method = 'online' AND v_booking.ride_payment_status = 'captured' THEN
      v_booking.commission_amount_paise
    ELSE
      v_commission_paise
  END;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = 'completed',
    rider_reported_fare_paise = v_reported_fare,
    commission_amount_paise = v_effective_commission_paise,
    commission_settled = CASE
      WHEN v_booking.payment_method = 'cash' AND v_commission_paise = 0 THEN true
      ELSE v_booking.commission_settled
    END,
    fare_mismatch = CASE
      WHEN v_fare_mismatch THEN true
      ELSE v_booking.fare_mismatch
    END,
    fare_dispute_status = CASE
      WHEN v_fare_mismatch AND v_booking.fare_dispute_status = 'none' THEN 'flagged'::public.fare_dispute_status
      ELSE v_booking.fare_dispute_status
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.payment_method = 'cash' THEN
    IF v_commission_paise > 0 THEN
      v_new_unpaid_rides := v_rider.unpaid_cash_rides_count + 1;
      v_new_due_paise := v_rider.commission_due_paise + v_commission_paise;
      v_now_blocked := v_rider.is_dues_blocked OR (
        v_new_unpaid_rides >= v_settings.max_unpaid_cash_rides
        AND v_new_due_paise > 0
      );

      PERFORM set_config('app.bypass_column_guard', 'on', true);

      UPDATE public.riders
      SET
        unpaid_cash_rides_count = v_new_unpaid_rides,
        commission_due_paise = v_new_due_paise,
        is_dues_blocked = v_now_blocked,
        is_online = CASE WHEN v_now_blocked THEN false ELSE v_rider.is_online END
      WHERE id = v_caller_rider_id;

      PERFORM set_config('app.bypass_column_guard', 'off', true);

      INSERT INTO public.rider_commission_ledger (
        rider_id,
        booking_id,
        entry_type,
        commission_delta_paise,
        rider_net_earnings_delta_paise,
        unpaid_cash_rides_delta,
        commission_due_after_paise,
        unpaid_cash_rides_after,
        notes,
        created_by
      )
      VALUES (
        v_caller_rider_id,
        p_booking_id,
        'cash_ride_commission',
        v_commission_paise,
        0,
        1,
        v_new_due_paise,
        v_new_unpaid_rides,
        'Cash ride NGO commission accrued on completion',
        v_user_id
      );

      v_commission_posted := jsonb_build_object(
        'payment_method', 'cash',
        'commission_amount_paise', v_commission_paise,
        'unpaid_cash_rides_count', v_new_unpaid_rides,
        'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
        'commission_due_paise', v_new_due_paise,
        'is_dues_blocked', v_now_blocked
      );
    ELSE
      v_now_blocked := v_rider.is_dues_blocked;
      v_commission_posted := jsonb_build_object(
        'payment_method', 'cash',
        'commission_amount_paise', 0,
        'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
        'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
        'commission_due_paise', v_rider.commission_due_paise,
        'is_dues_blocked', v_rider.is_dues_blocked
      );
    END IF;
  ELSE
    v_now_blocked := v_rider.is_dues_blocked;
    v_commission_posted := jsonb_build_object(
      'payment_method', 'online',
      'commission_amount_paise', v_effective_commission_paise,
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
      'commission_due_paise', v_rider.commission_due_paise,
      'is_dues_blocked', v_rider.is_dues_blocked
    );
  END IF;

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
    p_booking_id,
    'status_changed',
    'in_progress',
    'completed',
    v_user_id,
    'rider',
    jsonb_build_object(
      'rider_id', v_caller_rider_id,
      'payment_method', v_booking.payment_method,
      'rider_reported_fare_paise', v_reported_fare,
      'commission_amount_paise', v_effective_commission_paise,
      'fare_mismatch', v_fare_mismatch,
      'rider_dues_blocked', v_now_blocked
    )
  );

  IF v_fare_mismatch THEN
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
      p_booking_id,
      'fare_mismatch_flagged',
      'in_progress',
      'completed',
      NULL,
      'system',
      jsonb_build_object(
        'agreed_fare_paise', v_booking.agreed_fare_paise,
        'rider_reported_fare_paise', v_reported_fare
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'commission_posted', v_commission_posted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_ride_status(uuid, public.booking_status, integer) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 7 Migration 4 RLS completeness verified across all % public tables.', v_table_count;
END $$;
