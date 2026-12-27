-- ============================================================================
-- Phase 12, Migration 1 (Task 12.1): Service Cities & Driver Service Locations
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Service Cities (V2 Pickup Boundaries)
-- ----------------------------------------------------------------------------
CREATE TABLE public.service_cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (
    code ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    AND char_length(code) BETWEEN 2 AND 64
  ),
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 2 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  boundary extensions.geography NOT NULL CHECK (
    extensions.ST_SRID(boundary::extensions.geometry) = 4326
    AND extensions.ST_GeometryType(boundary::extensions.geometry) IN ('ST_Polygon', 'ST_MultiPolygon')
    AND extensions.ST_IsValid(boundary::extensions.geometry)
    AND NOT extensions.ST_IsEmpty(boundary::extensions.geometry)
  ),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_service_cities_boundary_gist
  ON public.service_cities USING GIST (boundary);

CREATE INDEX idx_service_cities_active_code
  ON public.service_cities (is_active, code);

CREATE TRIGGER trg_service_cities_set_updated_at
  BEFORE UPDATE ON public.service_cities
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.service_cities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.service_cities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.service_cities TO authenticated, service_role;
GRANT ALL ON TABLE public.service_cities TO service_role;

CREATE POLICY service_cities_select_active_or_admin
  ON public.service_cities
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (is_active = true AND public.auth_is_active_user())
  );

-- ----------------------------------------------------------------------------
-- 2. Driver Service Locations (Driver <-> City Memberships)
-- ----------------------------------------------------------------------------
CREATE TABLE public.driver_service_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id uuid NOT NULL REFERENCES public.riders (id) ON DELETE RESTRICT,
  city_id uuid NOT NULL REFERENCES public.service_cities (id) ON DELETE RESTRICT,
  approval_status public.rider_approval_status NOT NULL DEFAULT 'pending',
  is_active boolean NOT NULL DEFAULT true,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_driver_service_locations_rider_city UNIQUE (rider_id, city_id)
);

CREATE INDEX idx_driver_service_locations_active_city_rider
  ON public.driver_service_locations (city_id, rider_id)
  WHERE approval_status = 'approved' AND is_active = true;

CREATE INDEX idx_driver_service_locations_rider
  ON public.driver_service_locations (rider_id);

CREATE TRIGGER trg_driver_service_locations_set_updated_at
  BEFORE UPDATE ON public.driver_service_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.driver_service_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.driver_service_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.driver_service_locations TO authenticated, service_role;
GRANT ALL ON TABLE public.driver_service_locations TO service_role;

CREATE POLICY driver_service_locations_select_own_or_admin
  ON public.driver_service_locations
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
  );

-- ----------------------------------------------------------------------------
-- 3. RPC: public.list_service_cities(p_page, p_page_size)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_service_cities(
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 50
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
  v_caller_id := auth.uid();

  IF NOT v_is_service_role THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_page IS NULL OR p_page < 1 OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.service_cities sc
  WHERE sc.is_active = true;

  v_total_pages := CASE
    WHEN v_total = 0 THEN 0
    ELSE ceil(v_total::numeric / p_page_size)::integer
  END;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sub.id,
        'code', sub.code,
        'label', sub.label
      )
      ORDER BY sub.label ASC, sub.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM (
    SELECT sc.id, sc.code, sc.label
    FROM public.service_cities sc
    WHERE sc.is_active = true
    ORDER BY sc.label ASC, sc.id ASC
    LIMIT p_page_size
    OFFSET (p_page - 1) * p_page_size
  ) AS sub;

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

REVOKE ALL ON FUNCTION public.list_service_cities(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_service_cities(integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.resolve_service_city(p_pickup_lat, p_pickup_lng)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_service_city(
  p_pickup_lat double precision,
  p_pickup_lng double precision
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
  v_point extensions.geography;
  v_match_count integer := 0;
  v_city_id uuid;
  v_city_code text;
  v_city_label text;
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

  IF NOT v_is_service_role THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION '[AUTH_REQUIRED] Authentication is required.'
        USING ERRCODE = 'P0001';
    END IF;
    IF NOT public.auth_is_active_user() THEN
      RAISE EXCEPTION '[ACCOUNT_SUSPENDED] Your account is suspended or deactivated.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_pickup_lat IS NULL
     OR p_pickup_lng IS NULL
     OR NOT (p_pickup_lat BETWEEN -90 AND 90)
     OR NOT (p_pickup_lng BETWEEN -180 AND 180)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Pickup coordinates must be valid latitude [-90, 90] and longitude [-180, 180].'
      USING ERRCODE = 'P0001';
  END IF;

  v_point := extensions.ST_SetSRID(
    extensions.ST_MakePoint(p_pickup_lng, p_pickup_lat),
    4326
  )::extensions.geography;

  SELECT
    count(*)::integer,
    (array_agg(sc.id ORDER BY sc.code ASC, sc.id ASC))[1],
    (array_agg(sc.code ORDER BY sc.code ASC, sc.id ASC))[1],
    (array_agg(sc.label ORDER BY sc.code ASC, sc.id ASC))[1]
  INTO v_match_count, v_city_id, v_city_code, v_city_label
  FROM public.service_cities sc
  WHERE sc.is_active = true
    AND extensions.ST_Covers(sc.boundary, v_point);

  IF v_match_count = 0 THEN
    RAISE EXCEPTION '[UNSUPPORTED_PICKUP] Pickup location is outside all active service cities.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_match_count >= 2 THEN
    RAISE EXCEPTION '[AMBIGUOUS_CITY] Pickup location matches multiple active service cities. Please adjust the pickup pin.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'id', v_city_id,
    'code', v_city_code,
    'label', v_city_label
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_service_city(double precision, double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_service_city(double precision, double precision) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Synthetic Test Service City Boundaries (Idempotent)
-- ----------------------------------------------------------------------------
INSERT INTO public.service_cities (code, label, is_active, boundary)
VALUES
  (
    'pune',
    'Pune',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((73.70 18.40, 74.02 18.40, 74.02 18.68, 73.70 18.68, 73.70 18.40))'
      ),
      4326
    )::extensions.geography
  ),
  (
    'mumbai',
    'Mumbai',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((72.75 18.88, 73.05 18.88, 73.05 19.30, 72.75 19.30, 72.75 18.88))'
      ),
      4326
    )::extensions.geography
  ),
  (
    'silchar',
    'Silchar',
    true,
    extensions.ST_SetSRID(
      extensions.ST_GeomFromText(
        'POLYGON((92.65 24.70, 92.95 24.70, 92.95 24.95, 92.65 24.95, 92.65 24.70))'
      ),
      4326
    )::extensions.geography
  )
ON CONFLICT (code) DO NOTHING;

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

  RAISE NOTICE 'Phase 12 Migration 1 RLS completeness verified across all % public tables.', v_table_count;
END $$;
