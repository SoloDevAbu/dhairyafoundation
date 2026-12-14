-- ============================================================================
-- Phase 9, Migration 2: Audited Admin Blood Donor, Blood Request &
-- Contact Enquiry RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.admin_search_blood_donors(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_search_blood_donors(
  p_blood_group public.blood_group DEFAULT NULL,
  p_city_area text DEFAULT NULL,
  p_only_available boolean DEFAULT NULL,
  p_only_eligible_cooldown boolean DEFAULT false,
  p_only_verified boolean DEFAULT NULL,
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
  v_clean_city_area text;
  v_escaped_city_area text;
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

  IF p_page IS NULL
     OR p_page < 1
     OR p_page_size IS NULL
     OR p_page_size < 1
     OR p_page_size > 100
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Invalid pagination parameters (page >= 1, page_size 1..100).'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_city_area := NULLIF(trim(COALESCE(p_city_area, '')), '');
  IF v_clean_city_area IS NOT NULL THEN
    IF length(v_clean_city_area) > 120 THEN
      RAISE EXCEPTION '[VALIDATION_ERROR] City area filter must be 120 characters or fewer.'
        USING ERRCODE = 'P0001';
    END IF;
    v_escaped_city_area := replace(replace(replace(v_clean_city_area, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.blood_donors bd
  WHERE (p_blood_group IS NULL OR bd.blood_group = p_blood_group)
    AND (v_escaped_city_area IS NULL OR bd.city_area ILIKE '%' || v_escaped_city_area || '%' ESCAPE '\')
    AND (p_only_available IS NULL OR bd.is_available = p_only_available)
    AND (p_only_verified IS NULL OR bd.is_verified = p_only_verified)
    AND (
      COALESCE(p_only_eligible_cooldown, false) = false
      OR bd.last_donated_on IS NULL
      OR bd.last_donated_on <= (CURRENT_DATE - 90)
    );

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
      bd.id,
      bd.created_at,
      to_jsonb(bd) || jsonb_build_object(
        'is_cooldown_eligible',
        (bd.last_donated_on IS NULL OR bd.last_donated_on <= (CURRENT_DATE - 90))
      ) AS item
    FROM public.blood_donors bd
    WHERE (p_blood_group IS NULL OR bd.blood_group = p_blood_group)
      AND (v_escaped_city_area IS NULL OR bd.city_area ILIKE '%' || v_escaped_city_area || '%' ESCAPE '\')
      AND (p_only_available IS NULL OR bd.is_available = p_only_available)
      AND (p_only_verified IS NULL OR bd.is_verified = p_only_verified)
      AND (
        COALESCE(p_only_eligible_cooldown, false) = false
        OR bd.last_donated_on IS NULL
        OR bd.last_donated_on <= (CURRENT_DATE - 90)
      )
    ORDER BY bd.created_at DESC, bd.id DESC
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

REVOKE ALL ON FUNCTION public.admin_search_blood_donors(public.blood_group, text, boolean, boolean, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_blood_donors(public.blood_group, text, boolean, boolean, boolean, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.admin_update_blood_donor(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_blood_donor(
  p_donor_id uuid,
  p_is_verified boolean DEFAULT NULL,
  p_is_available boolean DEFAULT NULL,
  p_last_donated_on date DEFAULT NULL,
  p_notes text DEFAULT NULL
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
  v_clean_notes text;
  v_donor public.blood_donors%ROWTYPE;
  v_updated_donor public.blood_donors%ROWTYPE;
  v_next_verified boolean;
  v_next_available boolean;
  v_next_last_donated date;
  v_next_notes text;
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

  IF p_donor_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Donor ID is required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_last_donated_on IS NOT NULL AND p_last_donated_on > CURRENT_DATE THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Last donated date cannot be in the future.'
      USING ERRCODE = 'P0001';
  END IF;

  v_clean_notes := NULLIF(trim(COALESCE(p_notes, '')), '');
  IF v_clean_notes IS NOT NULL AND length(v_clean_notes) > 1000 THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Notes must be 1000 characters or fewer.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_donor
  FROM public.blood_donors bd
  WHERE bd.id = p_donor_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Blood donor not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_verified := COALESCE(p_is_verified, v_donor.is_verified);
  v_next_available := COALESCE(p_is_available, v_donor.is_available);
  v_next_last_donated := COALESCE(p_last_donated_on, v_donor.last_donated_on);
  v_next_notes := CASE
    WHEN p_notes IS NOT NULL THEN v_clean_notes
    ELSE v_donor.notes
  END;

  IF v_next_verified IS NOT DISTINCT FROM v_donor.is_verified
     AND v_next_available IS NOT DISTINCT FROM v_donor.is_available
     AND v_next_last_donated IS NOT DISTINCT FROM v_donor.last_donated_on
     AND v_next_notes IS NOT DISTINCT FROM v_donor.notes
  THEN
    RETURN jsonb_build_object(
      'donor', to_jsonb(v_donor),
      'updated', false
    );
  END IF;

  UPDATE public.blood_donors
  SET
    is_verified = v_next_verified,
    is_available = v_next_available,
    last_donated_on = v_next_last_donated,
    notes = v_next_notes
  WHERE id = p_donor_id
  RETURNING * INTO v_updated_donor;

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'blood_donor.updated',
    p_entity_type := 'blood_donor',
    p_entity_id := p_donor_id,
    p_before_state := jsonb_build_object(
      'is_verified', v_donor.is_verified,
      'is_available', v_donor.is_available,
      'last_donated_on', v_donor.last_donated_on,
      'notes', v_donor.notes
    ),
    p_after_state := jsonb_build_object(
      'is_verified', v_updated_donor.is_verified,
      'is_available', v_updated_donor.is_available,
      'last_donated_on', v_updated_donor.last_donated_on,
      'notes', v_updated_donor.notes
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'donor', to_jsonb(v_updated_donor),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_blood_donor(uuid, boolean, boolean, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_blood_donor(uuid, boolean, boolean, date, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_update_blood_request(...)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_blood_request(
  p_request_id uuid,
  p_status public.blood_request_status,
  p_admin_notes text DEFAULT NULL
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
  v_clean_notes text;
  v_next_notes text;
  v_req public.blood_requests%ROWTYPE;
  v_updated_req public.blood_requests%ROWTYPE;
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

  v_clean_notes := NULLIF(trim(COALESCE(p_admin_notes, '')), '');

  IF p_request_id IS NULL
     OR p_status IS NULL
     OR (v_clean_notes IS NOT NULL AND length(v_clean_notes) > 1000)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Request ID, valid status, and optional admin notes (<= 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.blood_requests br
  WHERE br.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Blood request not found.'
      USING ERRCODE = 'P0001';
  END IF;

  v_next_notes := COALESCE(v_clean_notes, v_req.admin_notes);

  IF v_req.status = p_status
     AND v_req.admin_notes IS NOT DISTINCT FROM v_next_notes
  THEN
    RETURN jsonb_build_object(
      'blood_request', to_jsonb(v_req),
      'updated', false
    );
  END IF;

  IF v_req.status IN ('fulfilled', 'cancelled', 'expired') AND p_status <> v_req.status THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Terminal blood requests (%) cannot transition to another status.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.blood_requests
  SET
    status = p_status,
    admin_notes = v_next_notes,
    handled_by = COALESCE(v_actor_id, handled_by)
  WHERE id = p_request_id
  RETURNING * INTO v_updated_req;

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'blood_request.status_updated',
    p_entity_type := 'blood_request',
    p_entity_id := p_request_id,
    p_before_state := jsonb_build_object(
      'status', v_req.status,
      'admin_notes', v_req.admin_notes,
      'handled_by', v_req.handled_by
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_req.status,
      'admin_notes', v_updated_req.admin_notes,
      'handled_by', v_updated_req.handled_by
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'blood_request', to_jsonb(v_updated_req),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_blood_request(uuid, public.blood_request_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_blood_request(uuid, public.blood_request_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_update_contact_enquiry(p_enquiry_id, p_status)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_contact_enquiry(
  p_enquiry_id uuid,
  p_status text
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
  v_clean_status text;
  v_enquiry public.contact_enquiries%ROWTYPE;
  v_updated_enquiry public.contact_enquiries%ROWTYPE;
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

  v_clean_status := lower(trim(COALESCE(p_status, '')));
  IF p_enquiry_id IS NULL OR v_clean_status NOT IN ('open', 'responded', 'closed') THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Enquiry ID and valid status (open, responded, closed) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_enquiry
  FROM public.contact_enquiries ce
  WHERE ce.id = p_enquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Contact enquiry not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_enquiry.status = v_clean_status THEN
    RETURN jsonb_build_object(
      'enquiry', to_jsonb(v_enquiry),
      'updated', false
    );
  END IF;

  IF v_enquiry.status = 'closed' AND v_clean_status <> 'closed' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Closed contact enquiries cannot be reopened to another status.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.contact_enquiries
  SET
    status = v_clean_status,
    handled_by = COALESCE(v_actor_id, handled_by)
  WHERE id = p_enquiry_id
  RETURNING * INTO v_updated_enquiry;

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'contact_enquiry.status_updated',
    p_entity_type := 'contact_enquiry',
    p_entity_id := p_enquiry_id,
    p_before_state := jsonb_build_object(
      'status', v_enquiry.status,
      'handled_by', v_enquiry.handled_by
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_enquiry.status,
      'handled_by', v_updated_enquiry.handled_by
    )
  );

  RETURN jsonb_build_object(
    'enquiry', to_jsonb(v_updated_enquiry),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_contact_enquiry(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_contact_enquiry(uuid, text) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 9 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
