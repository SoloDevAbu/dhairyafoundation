-- ============================================================================
-- Phase 19, Migration 1 (Task 19.1): Extended Admin Operations, City & Facility
-- Management, Request Monitoring, No-Show Evidence, Suspension Escalation,
-- and Complaint/Filter Extensions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Schema Extensions for No-Show Evidence & Complaint Ownership
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS no_show_at timestamptz,
  ADD COLUMN IF NOT EXISTS no_show_recorded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS no_show_evidence jsonb;

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_assigned_to_status
  ON public.complaints (assigned_to, status, created_at DESC)
  WHERE assigned_to IS NOT NULL;

-- Ensure state machine trigger sets `no_show_at` consistently when transitioning to `no_show`.
CREATE OR REPLACE FUNCTION public.enforce_booking_state_machine()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_allowed boolean := false;
BEGIN
  IF NEW.dispatch_mode IS DISTINCT FROM OLD.dispatch_mode THEN
    IF NOT (
      OLD.dispatch_mode IN ('auto', 'manual_admin')
      AND NEW.dispatch_mode IN ('auto', 'manual_admin')
    ) THEN
      RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot switch booking dispatch_mode between legacy and V2 (% -> %).',
        OLD.dispatch_mode,
        NEW.dispatch_mode
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.status = OLD.status THEN
    IF NEW.dispatch_mode IN ('auto', 'manual_admin')
       AND NEW.status = 'accepted'
       AND NEW.assigned_rider_id IS DISTINCT FROM OLD.assigned_rider_id
    THEN
      NEW.accepted_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.dispatch_mode = 'user_selected' THEN
    CASE OLD.status
      WHEN 'confirmed' THEN
        v_allowed := NEW.status IN ('driver_en_route', 'cancelled');
      WHEN 'driver_en_route' THEN
        v_allowed := NEW.status IN ('arrived_at_pickup', 'cancelled');
      WHEN 'arrived_at_pickup' THEN
        v_allowed := NEW.status IN ('in_progress', 'cancelled', 'no_show');
      WHEN 'in_progress' THEN
        v_allowed := NEW.status = 'completed';
      ELSE
        v_allowed := false;
    END CASE;
  ELSE
    CASE OLD.status
      WHEN 'requested' THEN
        v_allowed := NEW.status IN ('offering', 'accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin');
      WHEN 'offering' THEN
        v_allowed := NEW.status IN ('accepted', 'no_rider_available', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
      WHEN 'no_rider_available' THEN
        v_allowed := NEW.status IN ('offering', 'accepted', 'cancelled_by_user', 'cancelled_by_admin', 'expired');
      WHEN 'accepted' THEN
        v_allowed := NEW.status IN ('arrived_at_pickup', 'offering', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
      WHEN 'arrived_at_pickup' THEN
        v_allowed := NEW.status IN ('in_progress', 'accepted', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin');
      WHEN 'in_progress' THEN
        v_allowed := NEW.status IN ('completed', 'cancelled_by_admin');
      ELSE
        v_allowed := false;
    END CASE;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot transition booking status from % to % (%).',
      OLD.status,
      NEW.status,
      NEW.dispatch_mode
      USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status = 'accepted' THEN
    NEW.accepted_at := COALESCE(NEW.accepted_at, now());
  ELSIF NEW.status = 'arrived_at_pickup' THEN
    NEW.arrived_at := COALESCE(NEW.arrived_at, now());
  ELSIF NEW.status = 'in_progress' THEN
    NEW.started_at := COALESCE(NEW.started_at, now());
  ELSIF NEW.status = 'completed' THEN
    NEW.completed_at := COALESCE(NEW.completed_at, now());
  ELSIF NEW.status IN ('cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin', 'cancelled') THEN
    NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
  ELSIF NEW.status = 'no_show' THEN
    NEW.no_show_at := COALESCE(NEW.no_show_at, now());
  END IF;

  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_manage_service_city(...)
--    Creates or updates `service_cities` without hard deletion, enforces valid
--    SRID 4326 polygon/multipolygon boundaries, rejects overlapping active
--    cities (`AMBIGUOUS_CITY`), previews affected drivers, and writes audit_logs.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_manage_service_city(
  p_city_id uuid DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_label text DEFAULT NULL,
  p_boundary_geojson jsonb DEFAULT NULL,
  p_is_active boolean DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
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
  v_now timestamptz := now();

  v_clean_code text;
  v_clean_label text;
  v_geom extensions.geometry;
  v_geom_srid integer;
  v_geom_type text;
  v_parsed_boundary extensions.geography;

  v_before public.service_cities%ROWTYPE;
  v_city public.service_cities%ROWTYPE;
  v_final_code text;
  v_final_label text;
  v_final_boundary extensions.geography;
  v_final_is_active boolean;
  v_boundary_changed boolean := false;
  v_overlap_city record;

  v_total_memberships integer := 0;
  v_approved_active_drivers integer := 0;
  v_opted_in_drivers integer := 0;
  v_affected_drivers jsonb;

  v_request_hash text;
  v_idem_row record;
  v_audit_id uuid;
  v_city_json jsonb;
  v_result jsonb;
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

  IF p_code IS NOT NULL THEN
    v_clean_code := lower(trim(p_code));
    IF v_clean_code !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR char_length(v_clean_code) < 2 OR char_length(v_clean_code) > 64 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] City code must be 2 to 64 lowercase alphanumeric/hyphen characters.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_label IS NOT NULL THEN
    v_clean_label := trim(p_label);
    IF char_length(v_clean_label) < 2 OR char_length(v_clean_label) > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] City label must be between 2 and 100 characters.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_boundary_geojson IS NOT NULL THEN
    IF jsonb_typeof(p_boundary_geojson) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] boundary_geojson must be a GeoJSON Polygon or MultiPolygon object.'
        USING ERRCODE = 'P0001';
    END IF;

    BEGIN
      v_geom := extensions.ST_GeomFromGeoJSON(p_boundary_geojson::text);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Invalid GeoJSON boundary: %', SQLERRM
        USING ERRCODE = 'P0001';
    END;

    IF v_geom IS NULL OR extensions.ST_IsEmpty(v_geom) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city boundary cannot be empty.'
        USING ERRCODE = 'P0001';
    END IF;

    v_geom_srid := extensions.ST_SRID(v_geom);
    IF v_geom_srid = 0 THEN
      v_geom := extensions.ST_SetSRID(v_geom, 4326);
    ELSIF v_geom_srid <> 4326 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city boundary SRID must be 4326.'
        USING ERRCODE = 'P0001';
    END IF;

    v_geom_type := extensions.ST_GeometryType(v_geom);
    IF v_geom_type NOT IN ('ST_Polygon', 'ST_MultiPolygon') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city boundary must be a Polygon or MultiPolygon (got %).', v_geom_type
        USING ERRCODE = 'P0001';
    END IF;

    IF NOT extensions.ST_IsValid(v_geom) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city boundary geometry is invalid (self-intersecting or malformed ring).'
        USING ERRCODE = 'P0001';
    END IF;

    IF extensions.ST_XMin(v_geom) < -180 OR extensions.ST_XMax(v_geom) > 180
       OR extensions.ST_YMin(v_geom) < -90 OR extensions.ST_YMax(v_geom) > 90
    THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Service city boundary coordinates must lie within [-180, 180] longitude and [-90, 90] latitude.'
        USING ERRCODE = 'P0001';
    END IF;

    v_parsed_boundary := v_geom::extensions.geography;
  END IF;

  IF p_city_id IS NULL THEN
    IF v_clean_code IS NULL OR v_clean_label IS NULL OR v_parsed_boundary IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] code, label, and boundary_geojson are required to create a service city.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF v_clean_code IS NULL AND v_clean_label IS NULL AND v_parsed_boundary IS NULL AND p_is_active IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] At least one field (code, label, boundary_geojson, is_active) must be provided when updating a service city.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'city_id', p_city_id,
            'code', v_clean_code,
            'label', v_clean_label,
            'boundary_geojson', p_boundary_geojson,
            'is_active', p_is_active
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_manage_service_city'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_manage_service_city'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different service city payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF p_city_id IS NULL THEN
    v_final_code := v_clean_code;
    v_final_label := v_clean_label;
    v_final_boundary := v_parsed_boundary;
    v_final_is_active := COALESCE(p_is_active, true);

    IF EXISTS (SELECT 1 FROM public.service_cities sc WHERE sc.code = v_final_code) THEN
      RAISE EXCEPTION '[CONFLICT] A service city with code % already exists.', v_final_code
        USING ERRCODE = 'P0001';
    END IF;

    IF v_final_is_active THEN
      SELECT sc.id, sc.code, sc.label
      INTO v_overlap_city
      FROM public.service_cities sc
      WHERE sc.is_active = true
        AND extensions.ST_Intersects(sc.boundary, v_final_boundary)
        AND extensions.ST_Relate(
          sc.boundary::extensions.geometry,
          v_final_boundary::extensions.geometry,
          '2********'
        )
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION '[AMBIGUOUS_CITY] Active service city boundary overlaps with existing active city % (%).',
          v_overlap_city.label,
          v_overlap_city.code
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    INSERT INTO public.service_cities (
      code,
      label,
      is_active,
      boundary,
      created_by,
      updated_by
    )
    VALUES (
      v_final_code,
      v_final_label,
      v_final_is_active,
      v_final_boundary,
      v_actor_id,
      v_actor_id
    )
    RETURNING * INTO v_city;

    v_affected_drivers := jsonb_build_object(
      'total_memberships', 0,
      'approved_active_drivers', 0,
      'opted_in_drivers', 0
    );

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'service_city.created',
      p_entity_type := 'service_city',
      p_entity_id := v_city.id,
      p_before_state := NULL,
      p_after_state := jsonb_build_object(
        'code', v_city.code,
        'label', v_city.label,
        'is_active', v_city.is_active,
        'boundary_geojson', extensions.ST_AsGeoJSON(v_city.boundary::extensions.geometry)::jsonb
      ),
      p_reason := 'Created service city via admin_manage_service_city'
    );

    v_city_json := jsonb_build_object(
      'id', v_city.id,
      'code', v_city.code,
      'label', v_city.label,
      'is_active', v_city.is_active,
      'boundary_geojson', extensions.ST_AsGeoJSON(v_city.boundary::extensions.geometry)::jsonb,
      'created_at', v_city.created_at,
      'updated_at', v_city.updated_at
    );

    v_result := jsonb_build_object(
      'city', v_city_json,
      'created', true,
      'updated', false,
      'affected_drivers', v_affected_drivers,
      'audit_log_id', v_audit_id
    );
  ELSE
    SELECT *
    INTO v_before
    FROM public.service_cities sc
    WHERE sc.id = p_city_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Service city not found.'
        USING ERRCODE = 'P0001';
    END IF;

    v_final_code := COALESCE(v_clean_code, v_before.code);
    v_final_label := COALESCE(v_clean_label, v_before.label);
    v_final_boundary := COALESCE(v_parsed_boundary, v_before.boundary);
    v_final_is_active := COALESCE(p_is_active, v_before.is_active);
    v_boundary_changed := (
      v_parsed_boundary IS NOT NULL
      AND NOT extensions.ST_Equals(
        v_before.boundary::extensions.geometry,
        v_parsed_boundary::extensions.geometry
      )
    );

    SELECT
      count(DISTINCT dsl.rider_id) FILTER (WHERE dsl.is_active = true)::integer,
      count(DISTINCT dsl.rider_id) FILTER (WHERE dsl.is_active = true AND dsl.approval_status = 'approved')::integer,
      count(DISTINCT dsl.rider_id) FILTER (
        WHERE dsl.is_active = true
          AND dsl.approval_status = 'approved'
          AND r.approval_status = 'approved'
          AND r.requests_enabled = true
      )::integer
    INTO v_total_memberships, v_approved_active_drivers, v_opted_in_drivers
    FROM public.driver_service_locations dsl
    JOIN public.riders r ON r.id = dsl.rider_id
    WHERE dsl.city_id = v_before.id;

    v_affected_drivers := jsonb_build_object(
      'total_memberships', v_total_memberships,
      'approved_active_drivers', v_approved_active_drivers,
      'opted_in_drivers', v_opted_in_drivers
    );

    IF v_final_code IS NOT DISTINCT FROM v_before.code
       AND v_final_label IS NOT DISTINCT FROM v_before.label
       AND v_final_is_active IS NOT DISTINCT FROM v_before.is_active
       AND NOT v_boundary_changed
    THEN
      v_city_json := jsonb_build_object(
        'id', v_before.id,
        'code', v_before.code,
        'label', v_before.label,
        'is_active', v_before.is_active,
        'boundary_geojson', extensions.ST_AsGeoJSON(v_before.boundary::extensions.geometry)::jsonb,
        'created_at', v_before.created_at,
        'updated_at', v_before.updated_at
      );

      v_result := jsonb_build_object(
        'city', v_city_json,
        'created', false,
        'updated', false,
        'affected_drivers', v_affected_drivers,
        'audit_log_id', NULL
      );

      IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
        INSERT INTO public.idempotency_keys (
          actor_id, scope, idempotency_key, request_hash, response_status, response_body
        )
        VALUES (
          v_actor_id, 'admin_manage_service_city', p_idempotency_key::text, v_request_hash, 200, v_result
        );
      END IF;

      RETURN v_result;
    END IF;

    IF v_final_code IS DISTINCT FROM v_before.code
       AND EXISTS (
         SELECT 1
         FROM public.service_cities sc
         WHERE sc.code = v_final_code
           AND sc.id <> v_before.id
       )
    THEN
      RAISE EXCEPTION '[CONFLICT] A service city with code % already exists.', v_final_code
        USING ERRCODE = 'P0001';
    END IF;

    IF v_final_is_active THEN
      SELECT sc.id, sc.code, sc.label
      INTO v_overlap_city
      FROM public.service_cities sc
      WHERE sc.is_active = true
        AND sc.id <> v_before.id
        AND extensions.ST_Intersects(sc.boundary, v_final_boundary)
        AND extensions.ST_Relate(
          sc.boundary::extensions.geometry,
          v_final_boundary::extensions.geometry,
          '2********'
        )
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION '[AMBIGUOUS_CITY] Active service city boundary overlaps with existing active city % (%).',
          v_overlap_city.label,
          v_overlap_city.code
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    UPDATE public.service_cities
    SET
      code = v_final_code,
      label = v_final_label,
      is_active = v_final_is_active,
      boundary = v_final_boundary,
      updated_by = v_actor_id
    WHERE id = v_before.id
    RETURNING * INTO v_city;

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'service_city.updated',
      p_entity_type := 'service_city',
      p_entity_id := v_city.id,
      p_before_state := jsonb_build_object(
        'code', v_before.code,
        'label', v_before.label,
        'is_active', v_before.is_active,
        'boundary_changed', v_boundary_changed
      ),
      p_after_state := jsonb_build_object(
        'code', v_city.code,
        'label', v_city.label,
        'is_active', v_city.is_active,
        'boundary_changed', v_boundary_changed,
        'affected_drivers', v_affected_drivers
      ),
      p_reason := 'Updated service city via admin_manage_service_city'
    );

    v_city_json := jsonb_build_object(
      'id', v_city.id,
      'code', v_city.code,
      'label', v_city.label,
      'is_active', v_city.is_active,
      'boundary_geojson', extensions.ST_AsGeoJSON(v_city.boundary::extensions.geometry)::jsonb,
      'created_at', v_city.created_at,
      'updated_at', v_city.updated_at
    );

    v_result := jsonb_build_object(
      'city', v_city_json,
      'created', false,
      'updated', true,
      'affected_drivers', v_affected_drivers,
      'audit_log_id', v_audit_id
    );
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id, scope, idempotency_key, request_hash, response_status, response_body
    )
    VALUES (
      v_actor_id, 'admin_manage_service_city', p_idempotency_key::text, v_request_hash, 200, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_service_city(uuid, text, text, jsonb, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_service_city(uuid, text, text, jsonb, boolean, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_manage_facility(...)
--    Creates or updates `ambulance_facilities` while preserving historical
--    facility assignments and writing audit_logs.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_manage_facility(
  p_facility_id uuid DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_label text DEFAULT NULL,
  p_is_active boolean DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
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
  v_now timestamptz := now();

  v_clean_code text;
  v_clean_label text;
  v_before public.ambulance_facilities%ROWTYPE;
  v_facility public.ambulance_facilities%ROWTYPE;
  v_final_code text;
  v_final_label text;
  v_final_is_active boolean;
  v_affected_ambulances_count integer := 0;

  v_request_hash text;
  v_idem_row record;
  v_audit_id uuid;
  v_result jsonb;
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

  IF p_code IS NOT NULL THEN
    v_clean_code := lower(trim(p_code));
    IF v_clean_code !~ '^[a-z0-9]+(?:_[a-z0-9]+)*$' OR char_length(v_clean_code) < 2 OR char_length(v_clean_code) > 64 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Facility code must be 2 to 64 lowercase snake_case characters.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_label IS NOT NULL THEN
    v_clean_label := trim(p_label);
    IF char_length(v_clean_label) < 2 OR char_length(v_clean_label) > 100 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Facility label must be between 2 and 100 characters.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_facility_id IS NULL THEN
    IF v_clean_code IS NULL OR v_clean_label IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] code and label are required to create a facility.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF v_clean_code IS NULL AND v_clean_label IS NULL AND p_is_active IS NULL THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] At least one field (code, label, is_active) must be provided when updating a facility.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'facility_id', p_facility_id,
            'code', v_clean_code,
            'label', v_clean_label,
            'is_active', p_is_active
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_manage_facility'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_manage_facility'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different facility payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF p_facility_id IS NULL THEN
    v_final_code := v_clean_code;
    v_final_label := v_clean_label;
    v_final_is_active := COALESCE(p_is_active, true);

    IF EXISTS (
      SELECT 1
      FROM public.ambulance_facilities af
      WHERE af.code = v_final_code OR lower(af.label) = lower(v_final_label)
    ) THEN
      RAISE EXCEPTION '[CONFLICT] A facility with this code or label already exists.'
        USING ERRCODE = 'P0001';
    END IF;

    BEGIN
      INSERT INTO public.ambulance_facilities (
        code,
        label,
        is_active,
        created_by,
        updated_by
      )
      VALUES (
        v_final_code,
        v_final_label,
        v_final_is_active,
        v_actor_id,
        v_actor_id
      )
      RETURNING * INTO v_facility;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] A facility with this code or label already exists.'
        USING ERRCODE = 'P0001';
    END;

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'facility.created',
      p_entity_type := 'ambulance_facility',
      p_entity_id := v_facility.id,
      p_before_state := NULL,
      p_after_state := jsonb_build_object(
        'code', v_facility.code,
        'label', v_facility.label,
        'is_active', v_facility.is_active
      ),
      p_reason := 'Created ambulance facility via admin_manage_facility'
    );

    v_result := jsonb_build_object(
      'facility', to_jsonb(v_facility),
      'created', true,
      'updated', false,
      'affected_ambulances_count', 0,
      'audit_log_id', v_audit_id
    );
  ELSE
    SELECT *
    INTO v_before
    FROM public.ambulance_facilities af
    WHERE af.id = p_facility_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Ambulance facility not found.'
        USING ERRCODE = 'P0001';
    END IF;

    v_final_code := COALESCE(v_clean_code, v_before.code);
    v_final_label := COALESCE(v_clean_label, v_before.label);
    v_final_is_active := COALESCE(p_is_active, v_before.is_active);

    SELECT count(DISTINCT afa.ambulance_id)::integer
    INTO v_affected_ambulances_count
    FROM public.ambulance_facility_assignments afa
    WHERE afa.facility_id = v_before.id;

    IF v_final_code IS NOT DISTINCT FROM v_before.code
       AND v_final_label IS NOT DISTINCT FROM v_before.label
       AND v_final_is_active IS NOT DISTINCT FROM v_before.is_active
    THEN
      v_result := jsonb_build_object(
        'facility', to_jsonb(v_before),
        'created', false,
        'updated', false,
        'affected_ambulances_count', v_affected_ambulances_count,
        'audit_log_id', NULL
      );

      IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
        INSERT INTO public.idempotency_keys (
          actor_id, scope, idempotency_key, request_hash, response_status, response_body
        )
        VALUES (
          v_actor_id, 'admin_manage_facility', p_idempotency_key::text, v_request_hash, 200, v_result
        );
      END IF;

      RETURN v_result;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.ambulance_facilities af
      WHERE af.id <> v_before.id
        AND (af.code = v_final_code OR lower(af.label) = lower(v_final_label))
    ) THEN
      RAISE EXCEPTION '[CONFLICT] Another facility with this code or label already exists.'
        USING ERRCODE = 'P0001';
    END IF;

    BEGIN
      UPDATE public.ambulance_facilities
      SET
        code = v_final_code,
        label = v_final_label,
        is_active = v_final_is_active,
        updated_by = v_actor_id
      WHERE id = v_before.id
      RETURNING * INTO v_facility;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] Another facility with this code or label already exists.'
        USING ERRCODE = 'P0001';
    END;

    v_audit_id := public.write_audit_log(
      p_actor_id := v_actor_id,
      p_actor_role := v_actor_role,
      p_action := 'facility.updated',
      p_entity_type := 'ambulance_facility',
      p_entity_id := v_facility.id,
      p_before_state := jsonb_build_object(
        'code', v_before.code,
        'label', v_before.label,
        'is_active', v_before.is_active
      ),
      p_after_state := jsonb_build_object(
        'code', v_facility.code,
        'label', v_facility.label,
        'is_active', v_facility.is_active,
        'affected_ambulances_count', v_affected_ambulances_count
      ),
      p_reason := 'Updated ambulance facility via admin_manage_facility'
    );

    v_result := jsonb_build_object(
      'facility', to_jsonb(v_facility),
      'created', false,
      'updated', true,
      'affected_ambulances_count', v_affected_ambulances_count,
      'audit_log_id', v_audit_id
    );
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id, scope, idempotency_key, request_hash, response_status, response_body
    )
    VALUES (
      v_actor_id, 'admin_manage_facility', p_idempotency_key::text, v_request_hash, 200, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_facility(uuid, text, text, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_manage_facility(uuid, text, text, boolean, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_list_requests(...)
--    Admin-only paginated monitoring of V2 `ambulance_requests` bucketed by
--    `Asia/Kolkata` date. Redacts exact addresses, GPS pins, and KYC media.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_requests(
  p_city_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_date date DEFAULT NULL,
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
  v_now timestamptz := now();
  v_clean_status text;
  v_status_filter public.v2_request_status := NULL;
  v_day_start timestamptz;
  v_day_end timestamptz;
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

  v_clean_status := NULLIF(lower(trim(COALESCE(p_status, ''))), '');
  IF v_clean_status IS NOT NULL THEN
    BEGIN
      v_status_filter := v_clean_status::public.v2_request_status;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Invalid request status filter: %.', v_clean_status
        USING ERRCODE = 'P0001';
    END;
  END IF;

  IF p_date IS NOT NULL THEN
    v_day_start := (p_date::timestamp AT TIME ZONE 'Asia/Kolkata');
    v_day_end := ((p_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  END IF;

  WITH scoped AS (
    SELECT
      ar.id,
      ar.user_id,
      p.full_name AS requester_name,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_coarse_label,
      ar.destination_coarse_label,
      ar.distance_metres,
      ar.status AS persisted_status,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      GREATEST(0, floor(extract(epoch FROM (v_now - ar.created_at))))::integer AS age_seconds
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    JOIN public.profiles p ON p.id = ar.user_id
    WHERE (p_city_id IS NULL OR ar.city_id = p_city_id)
      AND (p_date IS NULL OR (ar.created_at >= v_day_start AND ar.created_at < v_day_end))
  ),
  filtered AS (
    SELECT *
    FROM scoped s
    WHERE v_status_filter IS NULL OR s.effective_status = v_status_filter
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
      p.full_name AS requester_name,
      ar.city_id,
      sc.code AS city_code,
      sc.label AS city_label,
      ar.pickup_coarse_label,
      ar.destination_coarse_label,
      ar.distance_metres,
      ar.status AS persisted_status,
      CASE
        WHEN ar.status = 'collecting' AND ar.expires_at <= v_now THEN 'expired'::public.v2_request_status
        ELSE ar.status
      END AS effective_status,
      ar.expires_at,
      ar.cancelled_at,
      ar.cancellation_reason,
      ar.created_at,
      ar.updated_at,
      GREATEST(0, floor(extract(epoch FROM (v_now - ar.created_at))))::integer AS age_seconds
    FROM public.ambulance_requests ar
    JOIN public.service_cities sc ON sc.id = ar.city_id
    JOIN public.profiles p ON p.id = ar.user_id
    WHERE (p_city_id IS NULL OR ar.city_id = p_city_id)
      AND (p_date IS NULL OR (ar.created_at >= v_day_start AND ar.created_at < v_day_end))
  ),
  filtered AS (
    SELECT *
    FROM scoped s
    WHERE v_status_filter IS NULL OR s.effective_status = v_status_filter
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY created_at DESC, id DESC
    LIMIT p_page_size
    OFFSET (p_page::bigint - 1) * p_page_size
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', pg.id,
        'user_id', pg.user_id,
        'requester_name', pg.requester_name,
        'city_id', pg.city_id,
        'city_code', pg.city_code,
        'city_label', pg.city_label,
        'pickup_coarse_label', pg.pickup_coarse_label,
        'destination_coarse_label', pg.destination_coarse_label,
        'distance_metres', pg.distance_metres,
        'status', pg.effective_status,
        'persisted_status', pg.persisted_status,
        'expires_at', pg.expires_at,
        'cancelled_at', pg.cancelled_at,
        'cancellation_reason', pg.cancellation_reason,
        'age_seconds', pg.age_seconds,
        'created_at_ist_date', to_char(pg.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD'),
        'created_at', pg.created_at,
        'updated_at', pg.updated_at,
        'recipient_count', COALESCE((
          SELECT count(*)::integer
          FROM public.request_recipients rr
          WHERE rr.request_id = pg.id
        ), 0),
        'delivery_counts', COALESCE((
          SELECT jsonb_build_object(
            'total_intents', count(*)::integer,
            'pending', count(*) FILTER (WHERE n.delivery_state = 'pending')::integer,
            'delivered', count(*) FILTER (WHERE n.delivery_state = 'delivered')::integer,
            'partial', count(*) FILTER (WHERE n.delivery_state = 'partial')::integer,
            'retry_scheduled', count(*) FILTER (WHERE n.delivery_state = 'retry_scheduled')::integer,
            'failed', count(*) FILTER (WHERE n.delivery_state = 'failed' OR n.fcm_status = 'failed')::integer,
            'skipped', count(*) FILTER (WHERE n.delivery_state = 'skipped')::integer,
            'superseded', count(*) FILTER (WHERE n.delivery_state = 'superseded')::integer
          )
          FROM public.notifications n
          WHERE n.request_id = pg.id
            AND n.type = 'v2_ambulance_request'
        ), jsonb_build_object(
          'total_intents', 0,
          'pending', 0,
          'delivered', 0,
          'partial', 0,
          'retry_scheduled', 0,
          'failed', 0,
          'skipped', 0,
          'superseded', 0
        )),
        'response_counts', COALESCE((
          SELECT jsonb_build_object(
            'pending', count(*) FILTER (
              WHERE (CASE WHEN pg.effective_status = 'expired' AND dr.status IN ('pending', 'accepted') THEN 'expired'::public.v2_response_status ELSE dr.status END) = 'pending'
            )::integer,
            'accepted', count(*) FILTER (
              WHERE (CASE WHEN pg.effective_status = 'expired' AND dr.status IN ('pending', 'accepted') THEN 'expired'::public.v2_response_status ELSE dr.status END) = 'accepted'
            )::integer,
            'rejected', count(*) FILTER (WHERE dr.status = 'rejected')::integer,
            'withdrawn', count(*) FILTER (WHERE dr.status = 'withdrawn')::integer,
            'selected', count(*) FILTER (WHERE dr.status = 'selected')::integer,
            'not_selected', count(*) FILTER (WHERE dr.status = 'not_selected')::integer,
            'expired', count(*) FILTER (
              WHERE (CASE WHEN pg.effective_status = 'expired' AND dr.status IN ('pending', 'accepted') THEN 'expired'::public.v2_response_status ELSE dr.status END) = 'expired'
            )::integer
          )
          FROM public.driver_responses dr
          WHERE dr.request_id = pg.id
        ), jsonb_build_object(
          'pending', 0,
          'accepted', 0,
          'rejected', 0,
          'withdrawn', 0,
          'selected', 0,
          'not_selected', 0,
          'expired', 0
        )),
        'booking', (
          SELECT jsonb_build_object(
            'id', b.id,
            'booking_code', b.booking_code,
            'status', b.status,
            'scheduled_start_at', b.scheduled_start_at,
            'expected_end_at', b.expected_end_at
          )
          FROM public.bookings b
          WHERE b.request_id = pg.id
          LIMIT 1
        )
      )
      ORDER BY pg.created_at DESC, pg.id DESC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM paged pg;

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

REVOKE ALL ON FUNCTION public.admin_list_requests(uuid, text, date, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_requests(uuid, text, date, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.admin_record_no_show(p_booking_id, p_evidence, p_idempotency_key)
--    Admin-only terminal transition for V2 `user_selected` bookings at
--    `arrived_at_pickup` when `now() >= scheduled_start_at`, requiring
--    documented contact attempts. Releases schedule block, supersedes pending
--    intents, notifies both parties, and logs booking_events + audit_logs.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_record_no_show(
  p_booking_id uuid,
  p_evidence jsonb,
  p_idempotency_key uuid DEFAULT NULL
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
  v_now timestamptz := now();

  v_notes text;
  v_attempts jsonb;
  v_attempt jsonb;
  v_channel text;
  v_outcome text;
  v_attempted_at text;
  v_sanitized_attempts jsonb := '[]'::jsonb;
  v_sanitized_evidence jsonb;

  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
  v_rider_user_id uuid;
  v_recipient_id uuid;
  v_notif_id uuid;
  v_intent_ids uuid[] := ARRAY[]::uuid[];

  v_request_hash text;
  v_idem_row record;
  v_audit_id uuid;
  v_result jsonb;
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

  IF p_booking_id IS NULL OR p_evidence IS NULL OR jsonb_typeof(p_evidence) <> 'object' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] booking_id and evidence JSON object are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_notes := NULLIF(trim(COALESCE(p_evidence ->> 'notes', '')), '');
  IF v_notes IS NULL OR char_length(v_notes) < 5 OR char_length(v_notes) > 1000 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Evidence notes (5 to 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_attempts := p_evidence -> 'contact_attempts';
  IF v_attempts IS NULL
     OR jsonb_typeof(v_attempts) <> 'array'
     OR jsonb_array_length(v_attempts) < 1
     OR jsonb_array_length(v_attempts) > 20
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Evidence must include between 1 and 20 documented contact_attempts.'
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_attempt IN SELECT * FROM jsonb_array_elements(v_attempts) LOOP
    IF jsonb_typeof(v_attempt) <> 'object' THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] Each contact_attempt must be a JSON object.'
        USING ERRCODE = 'P0001';
    END IF;
    v_channel := lower(trim(COALESCE(v_attempt ->> 'channel', '')));
    v_outcome := NULLIF(trim(COALESCE(v_attempt ->> 'outcome', '')), '');
    v_attempted_at := NULLIF(trim(COALESCE(v_attempt ->> 'attempted_at', '')), '');

    IF v_channel NOT IN ('phone', 'sms', 'in_app', 'other') THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.channel must be phone, sms, in_app, or other.'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_outcome IS NULL OR char_length(v_outcome) < 2 OR char_length(v_outcome) > 200 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.outcome must be between 2 and 200 characters.'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_attempted_at IS NOT NULL THEN
      BEGIN
        PERFORM v_attempted_at::timestamptz;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION '[VALIDATION_ERROR] contact_attempt.attempted_at must be a valid ISO timestamp.'
          USING ERRCODE = 'P0001';
      END;
    END IF;

    v_sanitized_attempts := v_sanitized_attempts || jsonb_build_object(
      'channel', v_channel,
      'outcome', v_outcome,
      'attempted_at', COALESCE(v_attempted_at, to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    );
  END LOOP;

  v_sanitized_evidence := jsonb_build_object(
    'contact_attempts', v_sanitized_attempts,
    'notes', v_notes
  );

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    v_request_hash := encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'booking_id', p_booking_id,
            'evidence', v_sanitized_evidence
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );

    DELETE FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_record_no_show'
      AND idempotency_key = p_idempotency_key::text
      AND expires_at < v_now;

    SELECT request_hash, response_body
    INTO v_idem_row
    FROM public.idempotency_keys
    WHERE actor_id = v_actor_id
      AND scope = 'admin_record_no_show'
      AND idempotency_key = p_idempotency_key::text
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem_row.request_hash <> v_request_hash THEN
        RAISE EXCEPTION '[IDEMPOTENCY_CONFLICT] Idempotency key reused with a different no-show payload.'
          USING ERRCODE = 'P0001';
      END IF;
      RETURN v_idem_row.response_body;
    END IF;
  END IF;

  IF v_booking.dispatch_mode <> 'user_selected' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] No-show recording is only supported for V2 user_selected bookings.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'arrived_at_pickup' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking must be at arrived_at_pickup to record no-show (current: %).', v_booking.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.scheduled_start_at IS NULL OR v_now < v_booking.scheduled_start_at THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot record no-show before the scheduled pickup time.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.skip_booking_status_event', 'on', true);

  UPDATE public.bookings
  SET
    status = 'no_show',
    no_show_at = v_now,
    no_show_recorded_by = v_actor_id,
    no_show_evidence = v_sanitized_evidence
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

  PERFORM set_config('app.skip_booking_status_event', 'off', true);

  UPDATE public.booking_schedule_blocks
  SET released_at = v_now
  WHERE booking_id = p_booking_id
    AND released_at IS NULL;

  UPDATE public.notifications
  SET
    delivery_state = 'superseded',
    fcm_status = CASE WHEN fcm_status = 'pending' THEN 'skipped' ELSE fcm_status END,
    fcm_error = COALESCE(fcm_error, 'booking_no_show')
  WHERE booking_id = p_booking_id
    AND delivery_state IN ('pending', 'retry_scheduled');

  INSERT INTO public.booking_events (
    booking_id,
    request_id,
    response_id,
    event_type,
    from_status,
    to_status,
    actor_id,
    actor_role,
    metadata
  )
  VALUES (
    p_booking_id,
    v_booking.request_id,
    v_booking.selected_response_id,
    'booking_no_show',
    'arrived_at_pickup',
    'no_show',
    v_actor_id,
    v_actor_role,
    jsonb_build_object(
      'no_show_at', v_now,
      'contact_attempts_count', jsonb_array_length(v_sanitized_attempts),
      'evidence', v_sanitized_evidence
    )
  );

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'booking.no_show_recorded',
    p_entity_type := 'booking',
    p_entity_id := p_booking_id,
    p_before_state := jsonb_build_object(
      'status', v_booking.status,
      'scheduled_start_at', v_booking.scheduled_start_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_booking.status,
      'no_show_at', v_updated_booking.no_show_at,
      'contact_attempts_count', jsonb_array_length(v_sanitized_attempts)
    ),
    p_reason := v_notes
  );

  SELECT r.user_id, dr.recipient_id
  INTO v_rider_user_id, v_recipient_id
  FROM public.riders r
  LEFT JOIN public.driver_responses dr ON dr.id = v_booking.selected_response_id
  WHERE r.id = v_booking.assigned_rider_id;

  INSERT INTO public.notifications (
    user_id, type, title, body, data, fcm_status, sms_status,
    request_id, recipient_id, booking_id, channel, schedule_revision,
    reminder_offset_minutes, due_at, delivery_state
  )
  VALUES (
    v_booking.user_id,
    'v2_booking_no_show',
    'Booking Marked No-Show',
    format('Booking %s was marked as no-show after documented contact attempts.', v_updated_booking.booking_code),
    jsonb_build_object(
      'type', 'v2_booking_no_show',
      'booking_id', p_booking_id,
      'booking_code', v_updated_booking.booking_code
    ),
    'pending', 'not_applicable',
    v_booking.request_id, NULL, p_booking_id, 'fcm',
    v_booking.schedule_revision, -1, v_now, 'pending'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_notif_id;

  IF v_notif_id IS NOT NULL THEN
    v_intent_ids := array_append(v_intent_ids, v_notif_id);
  END IF;

  IF v_rider_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, type, title, body, data, fcm_status, sms_status,
      request_id, recipient_id, booking_id, channel, schedule_revision,
      reminder_offset_minutes, due_at, delivery_state
    )
    VALUES (
      v_rider_user_id,
      'v2_booking_no_show',
      'Pickup Marked No-Show',
      format('Booking %s was closed as no-show; your schedule slot has been released.', v_updated_booking.booking_code),
      jsonb_build_object(
        'type', 'v2_booking_no_show',
        'booking_id', p_booking_id,
        'booking_code', v_updated_booking.booking_code
      ),
      'pending', 'not_applicable',
      v_booking.request_id, v_recipient_id, p_booking_id, 'fcm',
      v_booking.schedule_revision, -1, v_now, 'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_notif_id;

    IF v_notif_id IS NOT NULL THEN
      v_intent_ids := array_append(v_intent_ids, v_notif_id);
    END IF;
  END IF;

  v_result := jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'audit_log_id', v_audit_id,
    'notification_intent_ids', to_jsonb(v_intent_ids)
  );

  IF p_idempotency_key IS NOT NULL AND v_actor_id IS NOT NULL THEN
    INSERT INTO public.idempotency_keys (
      actor_id, scope, idempotency_key, request_hash, response_status, response_body
    )
    VALUES (
      v_actor_id, 'admin_record_no_show', p_idempotency_key::text, v_request_hash, 200, v_result
    );
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_no_show(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_no_show(uuid, jsonb, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. Extend `public.claim_due_notification_intents(...)` for Phase 19 Alert
--    and Resolution Notification Types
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
  v_booking public.bookings%ROWTYPE;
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

    SELECT *
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_claimed.user_id;

    IF NOT FOUND OR v_profile.account_status <> 'active' THEN
      v_is_valid := false;
      v_invalid_reason := 'recipient_account_inactive';
    END IF;

    IF v_is_valid AND v_claimed.type = 'v2_ambulance_request' AND v_claimed.request_id IS NOT NULL THEN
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

          IF NOT FOUND
             OR v_rider.approval_status <> 'approved'
             OR v_rider.requests_enabled = false
             OR v_rider.is_dues_blocked = true
          THEN
            v_is_valid := false;
            v_invalid_reason := 'driver_no_longer_eligible';
          END IF;
        END IF;
      END IF;
    ELSIF v_is_valid AND v_claimed.type = 'v2_request_closed' AND v_claimed.request_id IS NOT NULL THEN
      SELECT *
      INTO v_req
      FROM public.ambulance_requests ar
      WHERE ar.id = v_claimed.request_id;

      IF NOT FOUND OR v_req.status <> 'confirmed' THEN
        v_is_valid := false;
        v_invalid_reason := 'request_not_confirmed';
      END IF;
    ELSIF v_is_valid AND v_claimed.booking_id IS NOT NULL THEN
      SELECT *
      INTO v_booking
      FROM public.bookings b
      WHERE b.id = v_claimed.booking_id;

      IF NOT FOUND THEN
        v_is_valid := false;
        v_invalid_reason := 'booking_not_found';
      ELSIF v_claimed.type IN ('v2_booking_confirmed', 'v2_booking_rescheduled', 'v2_booking_reminder') THEN
        IF v_booking.status <> 'confirmed' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_confirmed:' || v_booking.status::text;
        ELSIF v_claimed.schedule_revision <> v_booking.schedule_revision THEN
          v_is_valid := false;
          v_invalid_reason := 'stale_schedule_revision';
        ELSIF v_claimed.type = 'v2_booking_reminder'
              AND v_booking.scheduled_start_at IS NOT NULL
              AND v_booking.scheduled_start_at <= v_now
        THEN
          v_is_valid := false;
          v_invalid_reason := 'reminder_pickup_elapsed';
        END IF;
      ELSIF v_claimed.type = 'v2_booking_cancelled' THEN
        IF v_booking.status <> 'cancelled' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_cancelled:' || v_booking.status::text;
        END IF;
      ELSIF v_claimed.type = 'v2_booking_no_show' THEN
        IF v_booking.status <> 'no_show' THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_not_no_show:' || v_booking.status::text;
        END IF;
      ELSIF v_claimed.type IN (
        'v2_booking_status',
        'v2_booking_arrived_at_pickup',
        'v2_booking_in_progress',
        'v2_booking_completed'
      ) THEN
        IF v_booking.status IN ('cancelled', 'no_show') THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_terminated:' || v_booking.status::text;
        ELSIF v_claimed.schedule_revision <> v_booking.schedule_revision THEN
          v_is_valid := false;
          v_invalid_reason := 'stale_schedule_revision';
        END IF;
      ELSIF v_claimed.type = 'v2_late_completion_overlap' THEN
        IF v_booking.status <> 'confirmed' THEN
          v_is_valid := false;
          v_invalid_reason := 'affected_booking_not_confirmed:' || v_booking.status::text;
        END IF;
      ELSIF v_claimed.type = 'v2_suspension_booking_alert' THEN
        IF v_booking.status NOT IN (
          'confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress',
          'requested', 'offering', 'accepted'
        ) THEN
          v_is_valid := false;
          v_invalid_reason := 'booking_no_longer_active:' || v_booking.status::text;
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

REVOKE ALL ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_due_notification_intents(integer, uuid, uuid[]) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. Extend `public.admin_list_riders(...)` with City & Opt-In Filters and
--    V2 City/Primary Vehicle Enrichment (Preserving Phase 10 Defaults)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_riders(
  public.rider_approval_status, boolean, boolean, text, text, text, integer, integer
);

CREATE OR REPLACE FUNCTION public.admin_list_riders(
  p_approval_status public.rider_approval_status DEFAULT NULL,
  p_is_online boolean DEFAULT NULL,
  p_is_dues_blocked boolean DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_sort_by text DEFAULT 'created_at',
  p_sort_dir text DEFAULT 'desc',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 20,
  p_city_id uuid DEFAULT NULL,
  p_requests_enabled boolean DEFAULT NULL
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
    AND (p_requests_enabled IS NULL OR r.requests_enabled = p_requests_enabled)
    AND (
      p_city_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.driver_service_locations dsl
        WHERE dsl.rider_id = r.id
          AND dsl.city_id = p_city_id
          AND dsl.is_active = true
      )
    )
    AND (
      v_escaped_search IS NULL
      OR p.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(p.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(r.vehicle_number, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR COALESCE(r.driving_license_number, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      OR EXISTS (
        SELECT 1
        FROM public.ambulances a
        WHERE a.rider_id = r.id
          AND a.registration_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
      )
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
          END,
          'service_cities', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', dsl.id,
                'city_id', sc.id,
                'code', sc.code,
                'label', sc.label,
                'approval_status', dsl.approval_status,
                'is_active', dsl.is_active
              )
              ORDER BY sc.code ASC, dsl.id ASC
            )
            FROM public.driver_service_locations dsl
            JOIN public.service_cities sc ON sc.id = dsl.city_id
            WHERE dsl.rider_id = r.id
          ), '[]'::jsonb),
          'primary_ambulance', (
            SELECT jsonb_build_object(
              'id', a.id,
              'registration_number', a.registration_number,
              'model', a.model,
              'category', a.category,
              'review_status', a.review_status
            )
            FROM public.ambulances a
            WHERE a.rider_id = r.id
              AND a.is_primary = true
            ORDER BY (a.review_status = 'approved') DESC, a.created_at DESC
            LIMIT 1
          )
        ) AS item
      FROM public.riders r
      JOIN public.profiles p ON p.id = r.user_id
      LEFT JOIN public.rider_locations rl ON rl.rider_id = r.id
      WHERE (p_approval_status IS NULL OR r.approval_status = p_approval_status)
        AND (p_is_online IS NULL OR r.is_online = p_is_online)
        AND (p_is_dues_blocked IS NULL OR r.is_dues_blocked = p_is_dues_blocked)
        AND (p_requests_enabled IS NULL OR r.requests_enabled = p_requests_enabled)
        AND (
          p_city_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.driver_service_locations dsl
            WHERE dsl.rider_id = r.id
              AND dsl.city_id = p_city_id
              AND dsl.is_active = true
          )
        )
        AND (
          v_escaped_search IS NULL
          OR p.full_name ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(p.phone, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(r.vehicle_number, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR COALESCE(r.driving_license_number, '') ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          OR EXISTS (
            SELECT 1
            FROM public.ambulances a
            WHERE a.rider_id = r.id
              AND a.registration_number ILIKE '%' || v_escaped_search || '%' ESCAPE '\'
          )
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

REVOKE ALL ON FUNCTION public.admin_list_riders(public.rider_approval_status, boolean, boolean, text, text, text, integer, integer, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_riders(public.rider_approval_status, boolean, boolean, text, text, text, integer, integer, uuid, boolean) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Extend `public.admin_list_bookings(...)` with City, Driver & IST Date
--    Filters + V2 City/Ambulance Enrichment (Preserving Phase 10 Defaults)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_bookings(
  public.booking_status, public.ride_payment_method, public.fare_dispute_status,
  boolean, timestamptz, timestamptz, text, text, text, integer, integer
);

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
  p_page_size integer DEFAULT 20,
  p_city_id uuid DEFAULT NULL,
  p_rider_id uuid DEFAULT NULL,
  p_date date DEFAULT NULL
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
  v_day_start timestamptz;
  v_day_end timestamptz;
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
  IF v_sort_by NOT IN ('created_at', 'agreed_fare_paise', 'completed_at', 'status', 'scheduled_start_at') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid sort_by value. Allowed: created_at, agreed_fare_paise, completed_at, status, scheduled_start_at.'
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

  IF p_date IS NOT NULL THEN
    v_day_start := (p_date::timestamp AT TIME ZONE 'Asia/Kolkata');
    v_day_end := ((p_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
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
    AND (p_city_id IS NULL OR b.city_id = p_city_id)
    AND (p_rider_id IS NULL OR b.assigned_rider_id = p_rider_id)
    AND (
      p_date IS NULL
      OR (
        COALESCE(b.scheduled_start_at, b.created_at) >= v_day_start
        AND COALESCE(b.scheduled_start_at, b.created_at) < v_day_end
      )
    )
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
              'vehicle_number', COALESCE(a.registration_number, r.vehicle_number),
              'vehicle_type', COALESCE(a.category::text, r.vehicle_type)
            )
            ELSE NULL
          END,
          'city', CASE
            WHEN sc.id IS NOT NULL THEN jsonb_build_object(
              'id', sc.id,
              'code', sc.code,
              'label', sc.label
            )
            ELSE NULL
          END,
          'ambulance', CASE
            WHEN a.id IS NOT NULL THEN jsonb_build_object(
              'id', a.id,
              'registration_number', a.registration_number,
              'model', a.model,
              'category', a.category
            )
            ELSE NULL
          END
        ) AS item
      FROM public.bookings b
      JOIN public.profiles pu ON pu.id = b.user_id
      LEFT JOIN public.riders r ON r.id = b.assigned_rider_id
      LEFT JOIN public.profiles pr ON pr.id = r.user_id
      LEFT JOIN public.service_cities sc ON sc.id = b.city_id
      LEFT JOIN public.ambulances a ON a.id = b.ambulance_id
      WHERE (p_status IS NULL OR b.status = p_status)
        AND (p_payment_method IS NULL OR b.payment_method = p_payment_method)
        AND (p_fare_dispute_status IS NULL OR b.fare_dispute_status = p_fare_dispute_status)
        AND (NOT COALESCE(p_only_fare_mismatch, false) OR b.fare_mismatch = true)
        AND (p_from_date IS NULL OR b.created_at >= p_from_date)
        AND (p_to_date IS NULL OR b.created_at <= p_to_date)
        AND (p_city_id IS NULL OR b.city_id = p_city_id)
        AND (p_rider_id IS NULL OR b.assigned_rider_id = p_rider_id)
        AND (
          p_date IS NULL
          OR (
            COALESCE(b.scheduled_start_at, b.created_at) >= v_day_start
            AND COALESCE(b.scheduled_start_at, b.created_at) < v_day_end
          )
        )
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
        CASE WHEN v_sort_by = 'scheduled_start_at' AND v_sort_dir = 'asc' THEN b.scheduled_start_at END ASC NULLS LAST,
        CASE WHEN v_sort_by = 'scheduled_start_at' AND v_sort_dir = 'desc' THEN b.scheduled_start_at END DESC NULLS LAST,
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

REVOKE ALL ON FUNCTION public.admin_list_bookings(public.booking_status, public.ride_payment_method, public.fare_dispute_status, boolean, timestamptz, timestamptz, text, text, text, integer, integer, uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_bookings(public.booking_status, public.ride_payment_method, public.fare_dispute_status, boolean, timestamptz, timestamptz, text, text, text, integer, integer, uuid, uuid, date) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. Extend `admin_set_rider_status` & `admin_update_account_status` to Flag
--    Future Confirmed & Active Bookings via `booking_events` + Staff Alert
--    Intents Without Silently Reassigning or Cancelling Journeys
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_rider_status(
  p_rider_id uuid,
  p_approval_status public.rider_approval_status,
  p_reason text DEFAULT NULL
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
  v_now timestamptz := now();
  v_clean_reason text;
  v_next_reason text;
  v_rider public.riders%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_updated_rider public.riders%ROWTYPE;
  v_affected_booking record;
  v_flagged_booking_ids uuid[] := ARRAY[]::uuid[];
  v_admin record;
  v_audit_id uuid;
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

  IF p_rider_id IS NULL
     OR p_approval_status IS NULL
     OR p_approval_status NOT IN ('approved', 'suspended')
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Rider ID and valid approval_status (approved or suspended) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_approval_status = 'suspended' AND (v_clean_reason IS NULL OR length(v_clean_reason) < 3) THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A suspension reason (at least 3 characters) is required.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_reason := CASE
    WHEN p_approval_status = 'approved' THEN NULL
    ELSE v_clean_reason
  END;

  SELECT *
  INTO v_rider
  FROM public.riders
  WHERE id = p_rider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Rider not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_approval_status = 'approved' THEN
    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = v_rider.user_id;

    IF NOT FOUND OR v_profile.account_status <> 'active' THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Cannot approve a rider whose user account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_rider.approval_status = p_approval_status
     AND v_rider.suspension_reason IS NOT DISTINCT FROM v_next_reason
     AND (p_approval_status <> 'suspended' OR (v_rider.is_online = false AND v_rider.requests_enabled = false))
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'rider', to_jsonb(v_rider),
      'audit_log_id', NULL,
      'flagged_booking_ids', '[]'::jsonb,
      'flagged_bookings_count', 0
    );
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.riders
  SET
    approval_status = p_approval_status,
    suspension_reason = v_next_reason,
    approved_by = CASE
      WHEN p_approval_status = 'approved' THEN COALESCE(v_actor_id, approved_by)
      ELSE approved_by
    END,
    approved_at = CASE
      WHEN p_approval_status = 'approved' THEN COALESCE(approved_at, now())
      ELSE approved_at
    END,
    is_online = CASE
      WHEN p_approval_status = 'suspended' THEN false
      ELSE is_online
    END,
    requests_enabled = CASE
      WHEN p_approval_status = 'suspended' THEN false
      ELSE requests_enabled
    END
  WHERE id = v_rider.id
  RETURNING * INTO v_updated_rider;

  -- Flag upcoming confirmed or active journeys for staff review without
  -- silently cancelling or reassigning them.
  IF p_approval_status = 'suspended' THEN
    FOR v_affected_booking IN
      SELECT b.*
      FROM public.bookings b
      WHERE b.assigned_rider_id = v_rider.id
        AND b.status IN ('confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress', 'accepted')
      ORDER BY COALESCE(b.scheduled_start_at, b.created_at) ASC, b.id ASC
    LOOP
      v_flagged_booking_ids := array_append(v_flagged_booking_ids, v_affected_booking.id);

      INSERT INTO public.booking_events (
        booking_id,
        request_id,
        response_id,
        event_type,
        from_status,
        to_status,
        actor_id,
        actor_role,
        metadata
      )
      VALUES (
        v_affected_booking.id,
        v_affected_booking.request_id,
        v_affected_booking.selected_response_id,
        'party_suspended_booking_flagged',
        v_affected_booking.status,
        v_affected_booking.status,
        v_actor_id,
        v_actor_role,
        jsonb_build_object(
          'suspended_party', 'driver',
          'target_rider_id', v_rider.id,
          'target_user_id', v_rider.user_id,
          'approval_status', 'suspended',
          'booking_status', v_affected_booking.status,
          'scheduled_start_at', v_affected_booking.scheduled_start_at,
          'escalation_required', true,
          'reason', v_clean_reason
        )
      );

      FOR v_admin IN
        SELECT p.id AS admin_user_id
        FROM public.profiles p
        WHERE p.role = 'admin'
          AND p.account_status = 'active'
      LOOP
        INSERT INTO public.notifications (
          user_id, type, title, body, data, fcm_status, sms_status,
          request_id, recipient_id, booking_id, channel, schedule_revision,
          reminder_offset_minutes, due_at, delivery_state
        )
        VALUES (
          v_admin.admin_user_id,
          'v2_suspension_booking_alert',
          'Suspended Driver Commitment Alert',
          format(
            'Booking %s (%s) requires staff review after driver suspension.',
            v_affected_booking.booking_code,
            v_affected_booking.status
          ),
          jsonb_build_object(
            'type', 'v2_suspension_booking_alert',
            'booking_id', v_affected_booking.id,
            'booking_code', v_affected_booking.booking_code,
            'suspended_party', 'driver',
            'target_rider_id', v_rider.id,
            'booking_status', v_affected_booking.status
          ),
          'pending', 'not_applicable',
          v_affected_booking.request_id, NULL, v_affected_booking.id, 'fcm',
          v_affected_booking.schedule_revision, -1, v_now, 'pending'
        )
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'rider.status_updated',
    p_entity_type := 'rider',
    p_entity_id := v_rider.id,
    p_before_state := jsonb_build_object(
      'approval_status', v_rider.approval_status,
      'suspension_reason', v_rider.suspension_reason,
      'is_online', v_rider.is_online,
      'requests_enabled', v_rider.requests_enabled
    ),
    p_after_state := jsonb_build_object(
      'approval_status', v_updated_rider.approval_status,
      'suspension_reason', v_updated_rider.suspension_reason,
      'is_online', v_updated_rider.is_online,
      'requests_enabled', v_updated_rider.requests_enabled,
      'flagged_booking_ids', to_jsonb(v_flagged_booking_ids)
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'updated', true,
    'rider', to_jsonb(v_updated_rider),
    'audit_log_id', v_audit_id,
    'flagged_booking_ids', to_jsonb(v_flagged_booking_ids),
    'flagged_bookings_count', COALESCE(array_length(v_flagged_booking_ids, 1), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_rider_status(uuid, public.rider_approval_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_rider_status(uuid, public.rider_approval_status, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_account_status(
  p_target_user_id uuid,
  p_status public.account_status,
  p_reason text DEFAULT NULL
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
  v_now timestamptz := now();
  v_clean_reason text;
  v_next_reason text;
  v_target public.profiles%ROWTYPE;
  v_updated public.profiles%ROWTYPE;
  v_linked_rider_id uuid;
  v_affected_booking record;
  v_flagged_booking_ids uuid[] := ARRAY[]::uuid[];
  v_admin record;
  v_audit_id uuid;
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

  IF p_target_user_id IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Target user ID and account status are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_actor_id IS NOT NULL AND p_target_user_id = v_actor_id AND p_status <> 'active' THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Administrators cannot suspend or deactivate their own account.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := NULLIF(trim(COALESCE(p_reason, '')), '');
  IF p_status IN ('suspended', 'deactivated') AND v_clean_reason IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] A reason is required when suspending or deactivating an account.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_reason := CASE
    WHEN p_status = 'active' THEN NULL
    ELSE v_clean_reason
  END;

  SELECT *
  INTO v_target
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Target user profile not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_target.account_status = p_status
     AND v_target.status_reason IS NOT DISTINCT FROM v_next_reason
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'id', v_target.id,
      'account_status', v_target.account_status,
      'status_reason', v_target.status_reason,
      'updated_at', v_target.updated_at,
      'audit_log_id', NULL,
      'flagged_booking_ids', '[]'::jsonb,
      'flagged_bookings_count', 0
    );
  END IF;

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.profiles
  SET
    account_status = p_status,
    status_reason = v_next_reason
  WHERE id = p_target_user_id
  RETURNING * INTO v_updated;

  SELECT r.id
  INTO v_linked_rider_id
  FROM public.riders r
  WHERE r.user_id = p_target_user_id
  LIMIT 1;

  IF p_status IN ('suspended', 'deactivated') THEN
    IF v_linked_rider_id IS NOT NULL THEN
      UPDATE public.riders
      SET
        is_online = false,
        requests_enabled = false
      WHERE id = v_linked_rider_id
        AND (is_online = true OR requests_enabled = true);
    END IF;

    -- Flag future confirmed & active bookings without silently cancelling or reassigning.
    FOR v_affected_booking IN
      SELECT b.*
      FROM public.bookings b
      WHERE (
        b.user_id = p_target_user_id
        OR (v_linked_rider_id IS NOT NULL AND b.assigned_rider_id = v_linked_rider_id)
      )
        AND b.status IN (
          'confirmed', 'driver_en_route', 'arrived_at_pickup', 'in_progress',
          'requested', 'offering', 'accepted'
        )
      ORDER BY COALESCE(b.scheduled_start_at, b.created_at) ASC, b.id ASC
    LOOP
      v_flagged_booking_ids := array_append(v_flagged_booking_ids, v_affected_booking.id);

      INSERT INTO public.booking_events (
        booking_id,
        request_id,
        response_id,
        event_type,
        from_status,
        to_status,
        actor_id,
        actor_role,
        metadata
      )
      VALUES (
        v_affected_booking.id,
        v_affected_booking.request_id,
        v_affected_booking.selected_response_id,
        'party_suspended_booking_flagged',
        v_affected_booking.status,
        v_affected_booking.status,
        v_actor_id,
        v_actor_role,
        jsonb_build_object(
          'suspended_party', CASE WHEN v_affected_booking.user_id = p_target_user_id THEN 'user' ELSE 'driver' END,
          'target_user_id', p_target_user_id,
          'target_rider_id', v_linked_rider_id,
          'account_status', p_status,
          'booking_status', v_affected_booking.status,
          'scheduled_start_at', v_affected_booking.scheduled_start_at,
          'escalation_required', true,
          'reason', v_clean_reason
        )
      );

      FOR v_admin IN
        SELECT p.id AS admin_user_id
        FROM public.profiles p
        WHERE p.role = 'admin'
          AND p.account_status = 'active'
      LOOP
        INSERT INTO public.notifications (
          user_id, type, title, body, data, fcm_status, sms_status,
          request_id, recipient_id, booking_id, channel, schedule_revision,
          reminder_offset_minutes, due_at, delivery_state
        )
        VALUES (
          v_admin.admin_user_id,
          'v2_suspension_booking_alert',
          'Suspended Party Commitment Alert',
          format(
            'Booking %s (%s) requires staff review after account %s.',
            v_affected_booking.booking_code,
            v_affected_booking.status,
            p_status
          ),
          jsonb_build_object(
            'type', 'v2_suspension_booking_alert',
            'booking_id', v_affected_booking.id,
            'booking_code', v_affected_booking.booking_code,
            'suspended_party', CASE WHEN v_affected_booking.user_id = p_target_user_id THEN 'user' ELSE 'driver' END,
            'target_user_id', p_target_user_id,
            'booking_status', v_affected_booking.status
          ),
          'pending', 'not_applicable',
          v_affected_booking.request_id, NULL, v_affected_booking.id, 'fcm',
          v_affected_booking.schedule_revision, -1, v_now, 'pending'
        )
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'account_status_updated',
    p_entity_type := 'profile',
    p_entity_id := p_target_user_id,
    p_before_state := jsonb_build_object(
      'account_status', v_target.account_status,
      'status_reason', v_target.status_reason
    ),
    p_after_state := jsonb_build_object(
      'account_status', v_updated.account_status,
      'status_reason', v_updated.status_reason,
      'flagged_booking_ids', to_jsonb(v_flagged_booking_ids)
    ),
    p_reason := v_clean_reason
  );

  RETURN jsonb_build_object(
    'updated', true,
    'id', v_updated.id,
    'account_status', v_updated.account_status,
    'status_reason', v_updated.status_reason,
    'updated_at', v_updated.updated_at,
    'audit_log_id', v_audit_id,
    'flagged_booking_ids', to_jsonb(v_flagged_booking_ids),
    'flagged_bookings_count', COALESCE(array_length(v_flagged_booking_ids, 1), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_account_status(uuid, public.account_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. Extend `admin_update_complaint` (Owner Assignment, Booking History Link
--     & Complainant Notification) + Enrich `admin_list_operations_queue`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_complaint(uuid, public.complaint_status, text);

CREATE OR REPLACE FUNCTION public.admin_update_complaint(
  p_complaint_id uuid,
  p_status public.complaint_status,
  p_resolution_notes text DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL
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
  v_now timestamptz := now();
  v_clean_notes text;
  v_effective_assigned_to uuid;
  v_complaint public.complaints%ROWTYPE;
  v_updated_complaint public.complaints%ROWTYPE;
  v_linked_booking public.bookings%ROWTYPE;
  v_notif_id uuid;
  v_audit_id uuid;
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

  v_clean_notes := NULLIF(trim(COALESCE(p_resolution_notes, '')), '');

  IF p_complaint_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('in_review', 'resolved', 'dismissed')
     OR (v_clean_notes IS NOT NULL AND length(v_clean_notes) > 1000)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Complaint ID, valid status (in_review, resolved, dismissed), and resolution notes (<= 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_status IN ('resolved', 'dismissed')
     AND length(COALESCE(v_clean_notes, '')) < 3
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Resolution notes are required when resolving or dismissing a complaint.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_assigned_to IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = p_assigned_to
        AND p.role = 'admin'
        AND p.account_status = 'active'
    ) THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] assigned_to must reference an active admin profile.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT *
  INTO v_complaint
  FROM public.complaints c
  WHERE c.id = p_complaint_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Complaint not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_effective_assigned_to := COALESCE(p_assigned_to, v_complaint.assigned_to);

  IF v_complaint.status = p_status
     AND COALESCE(v_complaint.resolution_notes, '') = COALESCE(v_clean_notes, v_complaint.resolution_notes, '')
     AND v_complaint.assigned_to IS NOT DISTINCT FROM v_effective_assigned_to
  THEN
    RETURN jsonb_build_object(
      'complaint', to_jsonb(v_complaint),
      'updated', false
    );
  END IF;

  IF v_complaint.status IN ('resolved', 'dismissed') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Closed complaints cannot transition to another status.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.complaints
  SET
    status = p_status,
    resolution_notes = COALESCE(v_clean_notes, resolution_notes),
    assigned_to = v_effective_assigned_to,
    resolved_by = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN v_actor_id
      ELSE resolved_by
    END,
    resolved_at = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN v_now
      ELSE resolved_at
    END
  WHERE id = p_complaint_id
  RETURNING * INTO v_updated_complaint;

  IF v_complaint.booking_id IS NOT NULL THEN
    SELECT *
    INTO v_linked_booking
    FROM public.bookings b
    WHERE b.id = v_complaint.booking_id;

    IF FOUND THEN
      INSERT INTO public.booking_events (
        booking_id,
        request_id,
        response_id,
        event_type,
        from_status,
        to_status,
        actor_id,
        actor_role,
        metadata
      )
      VALUES (
        v_linked_booking.id,
        v_linked_booking.request_id,
        v_linked_booking.selected_response_id,
        'complaint_updated',
        v_linked_booking.status,
        v_linked_booking.status,
        v_actor_id,
        v_actor_role,
        jsonb_build_object(
          'complaint_id', p_complaint_id,
          'from_complaint_status', v_complaint.status,
          'to_complaint_status', p_status,
          'assigned_to', v_effective_assigned_to
        )
      );
    END IF;
  END IF;

  IF v_complaint.status IS DISTINCT FROM p_status THEN
    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      body,
      data,
      fcm_status,
      sms_status,
      request_id,
      booking_id,
      channel,
      schedule_revision,
      reminder_offset_minutes,
      due_at,
      delivery_state
    )
    VALUES (
      v_complaint.reporter_user_id,
      'complaint_' || p_status::text,
      CASE
        WHEN p_status = 'in_review' THEN 'Complaint Under Review'
        WHEN p_status = 'resolved' THEN 'Complaint Resolved'
        ELSE 'Complaint Closed'
      END,
      CASE
        WHEN p_status = 'in_review' THEN 'Our NGO operations team is reviewing your complaint.'
        ELSE COALESCE(v_clean_notes, 'Your complaint has been updated by our operations team.')
      END,
      jsonb_build_object(
        'type', 'complaint_' || p_status::text,
        'complaint_id', p_complaint_id,
        'status', p_status,
        'booking_id', v_complaint.booking_id
      ),
      'pending',
      'not_applicable',
      v_linked_booking.request_id,
      v_complaint.booking_id,
      'fcm',
      COALESCE(v_linked_booking.schedule_revision, 0),
      -1,
      v_now,
      'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_notif_id;
  END IF;

  v_audit_id := public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'complaint.status_updated',
    p_entity_type := 'complaint',
    p_entity_id := p_complaint_id,
    p_before_state := jsonb_build_object(
      'status', v_complaint.status,
      'resolution_notes', v_complaint.resolution_notes,
      'assigned_to', v_complaint.assigned_to,
      'resolved_by', v_complaint.resolved_by,
      'resolved_at', v_complaint.resolved_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_complaint.status,
      'resolution_notes', v_updated_complaint.resolution_notes,
      'assigned_to', v_updated_complaint.assigned_to,
      'resolved_by', v_updated_complaint.resolved_by,
      'resolved_at', v_updated_complaint.resolved_at
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'complaint', to_jsonb(v_updated_complaint),
    'updated', true,
    'audit_log_id', v_audit_id,
    'notification_intent_id', v_notif_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text, uuid) TO authenticated, service_role;

-- Enrich `admin_list_operations_queue` complaints with `assigned_to_name`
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
            'booking_code', b.booking_code,
            'assigned_to_name', pa.full_name
          ) AS item
        FROM public.complaints c
        LEFT JOIN public.profiles p ON p.id = c.reporter_user_id
        LEFT JOIN public.bookings b ON b.id = c.booking_id
        LEFT JOIN public.profiles pa ON pa.id = c.assigned_to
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
-- 11. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 19 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
