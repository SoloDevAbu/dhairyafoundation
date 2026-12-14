-- ============================================================================
-- Phase 9, Migration 3: Security Hardening (Protected Donor Columns Trigger,
-- Atomic Blood Request Broadcast Claim Lock & Admin Bypass Guard)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Trigger: Protect public.blood_donors (user_id, is_verified) from direct
--    client-side PostgREST modification (Finding 4)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_blood_donor_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );

  IF current_setting('app.bypass_column_guard', true) = 'on'
     OR current_user = 'service_role'
     OR v_jwt_role = 'service_role'
     OR (current_user IN ('postgres', 'supabase_admin') AND v_jwt_role IS NULL)
  THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
  THEN
    RAISE EXCEPTION '[FORBIDDEN] Protected blood donor columns (user_id, is_verified) cannot be modified directly.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blood_donors_guard_protected_columns ON public.blood_donors;
CREATE TRIGGER trg_blood_donors_guard_protected_columns
  BEFORE UPDATE ON public.blood_donors
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_blood_donor_protected_columns();

-- ----------------------------------------------------------------------------
-- 2. Update public.admin_update_blood_donor(...) to set app.bypass_column_guard
--    around privileged is_verified updates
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

  PERFORM set_config('app.bypass_column_guard', 'on', true);

  UPDATE public.blood_donors
  SET
    is_verified = v_next_verified,
    is_available = v_next_available,
    last_donated_on = v_next_last_donated,
    notes = v_next_notes
  WHERE id = p_donor_id
  RETURNING * INTO v_updated_donor;

  PERFORM set_config('app.bypass_column_guard', 'off', true);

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
-- 3. RPC: public.claim_blood_request_broadcast(p_request_id, p_force_rebroadcast)
--    Atomically locks & claims broadcast_sent_at before external SMS/FCM I/O
--    to eliminate concurrent duplicate broadcast TOCTOU races (Finding 2).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_blood_request_broadcast(
  p_request_id uuid,
  p_force_rebroadcast boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_req public.blood_requests%ROWTYPE;
  v_updated public.blood_requests%ROWTYPE;
  v_prev_sent_at timestamptz;
BEGIN
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Blood request ID is required.'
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

  IF v_req.status NOT IN ('open', 'in_progress') THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Cannot broadcast blood request in % status.', v_req.status
      USING ERRCODE = 'P0001';
  END IF;

  IF v_req.broadcast_sent_at IS NOT NULL AND NOT COALESCE(p_force_rebroadcast, false) THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'reason', 'already_broadcasted',
      'previous_broadcast_sent_at', v_req.broadcast_sent_at,
      'blood_request', to_jsonb(v_req)
    );
  END IF;

  v_prev_sent_at := v_req.broadcast_sent_at;

  UPDATE public.blood_requests
  SET broadcast_sent_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'claimed', true,
    'reason', NULL,
    'previous_broadcast_sent_at', v_prev_sent_at,
    'blood_request', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_blood_request_broadcast(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_blood_request_broadcast(uuid, boolean) TO service_role;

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

  RAISE NOTICE 'Phase 9 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
