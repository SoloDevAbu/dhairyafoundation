-- ============================================================================
-- Phase 4, Migration 2: Rider Dispatch Eligibility & Online/Offline RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper RPC: public.is_rider_dispatch_eligible(p_rider_id uuid)
--    Single canonical SQL source of truth for all 6 dispatch eligibility rules.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_rider_dispatch_eligible(p_rider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.riders r
    JOIN public.profiles p ON p.id = r.user_id
    JOIN public.service_settings s ON s.id = 1
    JOIN public.rider_locations rl ON rl.rider_id = r.id
    WHERE r.id = p_rider_id
      AND p.account_status = 'active'
      AND r.approval_status = 'approved'
      AND r.is_online = true
      AND r.is_dues_blocked = false
      AND r.unpaid_cash_rides_count < s.max_unpaid_cash_rides
      AND rl.updated_at >= now() - make_interval(secs => s.location_stale_seconds)
      AND (
        CASE
          WHEN s.service_polygon IS NOT NULL THEN
            extensions.ST_Covers(s.service_polygon, rl.location)
          ELSE
            extensions.ST_DWithin(rl.location, s.service_center, s.service_radius_meters)
        END
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.assigned_rider_id = r.id
          AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_rider_dispatch_eligible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_rider_dispatch_eligible(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.get_rider_eligibility_status(p_rider_id uuid DEFAULT NULL)
--    Returns granular 6-check dispatch eligibility breakdown + live dues summary.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_rider_eligibility_status(
  p_rider_id uuid DEFAULT NULL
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
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_location public.rider_locations%ROWTYPE;
  v_has_location boolean := false;
  v_account_active boolean;
  v_rider_approved boolean;
  v_is_online boolean;
  v_within_cash_dues_limit boolean;
  v_no_active_booking boolean;
  v_location_fresh boolean;
  v_within_service_area boolean;
  v_is_eligible boolean;
  v_blocking_reasons text[] := ARRAY[]::text[];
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

  IF p_rider_id IS NULL THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID is required when called without a user session.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE user_id = v_caller_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Rider profile not found.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT *
    INTO v_rider
    FROM public.riders
    WHERE id = p_rider_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Rider not found.'
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT v_is_service_role
       AND v_rider.user_id <> v_caller_id
       AND NOT public.auth_is_admin()
    THEN
      RAISE EXCEPTION '[FORBIDDEN] You do not have permission to inspect another rider''s eligibility.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_rider.user_id;

  SELECT *
  INTO v_settings
  FROM public.service_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[INTERNAL_ERROR] Service settings are not initialized.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_location
  FROM public.rider_locations
  WHERE rider_id = v_rider.id;
  v_has_location := FOUND;

  v_account_active := (v_profile.account_status = 'active');
  v_rider_approved := (v_rider.approval_status = 'approved');
  v_is_online := v_rider.is_online;
  v_within_cash_dues_limit := (
    v_rider.is_dues_blocked = false
    AND v_rider.unpaid_cash_rides_count < v_settings.max_unpaid_cash_rides
  );
  v_no_active_booking := NOT EXISTS (
    SELECT 1
    FROM public.bookings b
    WHERE b.assigned_rider_id = v_rider.id
      AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
  );
  v_location_fresh := (
    v_has_location
    AND v_location.updated_at >= now() - make_interval(secs => v_settings.location_stale_seconds)
  );
  v_within_service_area := (
    v_has_location
    AND CASE
      WHEN v_settings.service_polygon IS NOT NULL THEN
        extensions.ST_Covers(v_settings.service_polygon, v_location.location)
      ELSE
        extensions.ST_DWithin(
          v_location.location,
          v_settings.service_center,
          v_settings.service_radius_meters
        )
    END
  );

  IF NOT v_account_active THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'ACCOUNT_SUSPENDED');
  END IF;
  IF NOT v_rider_approved THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RIDER_NOT_APPROVED');
  END IF;
  IF NOT v_is_online THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RIDER_OFFLINE');
  END IF;
  IF NOT v_within_cash_dues_limit THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'COMMISSION_DUES_LIMIT_REACHED');
  END IF;
  IF NOT v_no_active_booking THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RIDER_ALREADY_BUSY');
  END IF;
  IF NOT v_location_fresh THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'RIDER_LOCATION_STALE');
  END IF;
  IF v_has_location AND NOT v_within_service_area THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'OUT_OF_SERVICE_AREA');
  ELSIF NOT v_has_location THEN
    v_blocking_reasons := array_append(v_blocking_reasons, 'OUT_OF_SERVICE_AREA');
  END IF;

  v_is_eligible := (
    v_account_active
    AND v_rider_approved
    AND v_is_online
    AND v_within_cash_dues_limit
    AND v_no_active_booking
    AND v_location_fresh
    AND v_within_service_area
  );

  RETURN jsonb_build_object(
    'rider_id', v_rider.id,
    'is_eligible', v_is_eligible,
    'checks', jsonb_build_object(
      'account_active', v_account_active,
      'rider_approved', v_rider_approved,
      'is_online', v_is_online,
      'within_cash_dues_limit', v_within_cash_dues_limit,
      'no_active_booking', v_no_active_booking,
      'location_fresh', v_location_fresh,
      'within_service_area', v_within_service_area
    ),
    'dues_summary', jsonb_build_object(
      'unpaid_cash_rides_count', v_rider.unpaid_cash_rides_count,
      'max_unpaid_cash_rides', v_settings.max_unpaid_cash_rides,
      'commission_due_paise', v_rider.commission_due_paise,
      'is_dues_blocked', v_rider.is_dues_blocked
    ),
    'blocking_reasons', to_jsonb(v_blocking_reasons)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_rider_eligibility_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rider_eligibility_status(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.set_rider_online_status(p_is_online boolean)
--    Toggles availability; enforces ordered server-side prerequisites.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_rider_online_status(p_is_online boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_settings public.service_settings%ROWTYPE;
  v_location public.rider_locations%ROWTYPE;
  v_within_area boolean;
  v_updated public.riders%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_is_online IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] is_online boolean flag is required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_is_online = false THEN
    UPDATE public.riders
    SET is_online = false
    WHERE id = v_rider.id
    RETURNING * INTO v_updated;

    RETURN jsonb_build_object(
      'rider_id', v_updated.id,
      'is_online', v_updated.is_online,
      'last_online_at', v_updated.last_online_at
    );
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND OR v_profile.account_status <> 'active' THEN
    RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_rider.approval_status <> 'approved' THEN
    RAISE EXCEPTION '[RIDER_NOT_APPROVED] Rider account is not approved for dispatch.'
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

  IF v_rider.is_dues_blocked = true
     OR v_rider.unpaid_cash_rides_count >= v_settings.max_unpaid_cash_rides
  THEN
    RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending cash-ride commission dues before going online.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_location
  FROM public.rider_locations
  WHERE rider_id = v_rider.id;

  IF NOT FOUND
     OR v_location.updated_at < now() - make_interval(secs => v_settings.location_stale_seconds)
  THEN
    RAISE EXCEPTION '[RIDER_LOCATION_STALE] Fresh GPS location is required before going online.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_settings.service_polygon IS NOT NULL THEN
    v_within_area := extensions.ST_Covers(v_settings.service_polygon, v_location.location);
  ELSE
    v_within_area := extensions.ST_DWithin(
      v_location.location,
      v_settings.service_center,
      v_settings.service_radius_meters
    );
  END IF;

  IF NOT COALESCE(v_within_area, false) THEN
    RAISE EXCEPTION '[OUT_OF_SERVICE_AREA] Your current location is outside the operating service area.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.riders
  SET
    is_online = true,
    last_online_at = now()
  WHERE id = v_rider.id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'rider_id', v_updated.id,
    'is_online', v_updated.is_online,
    'last_online_at', v_updated.last_online_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_rider_online_status(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_rider_online_status(boolean) TO authenticated, service_role;
