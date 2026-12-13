-- ============================================================================
-- Phase 8, Migration 2: Ride Feedback, Complaints & Audited Admin
-- Dispute / Complaint Resolution RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: public.submit_ride_feedback(p_booking_id, p_rating, p_comment)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_ride_feedback(
  p_booking_id uuid,
  p_rating smallint,
  p_comment text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_clean_comment text;
  v_booking public.bookings%ROWTYPE;
  v_feedback public.ride_feedback%ROWTYPE;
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

  v_clean_comment := NULLIF(trim(COALESCE(p_comment, '')), '');

  IF p_booking_id IS NULL
     OR p_rating IS NULL
     OR p_rating < 1
     OR p_rating > 5
     OR (v_clean_comment IS NOT NULL AND length(v_clean_comment) > 1000)
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID, rating (1-5), and optional comment (<= 1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.user_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION '[FORBIDDEN] Only the booking user can submit ride feedback.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.status <> 'completed' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Feedback can only be submitted for a completed ride.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.assigned_rider_id IS NULL THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Feedback cannot be submitted without an assigned rider.'
      USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    INSERT INTO public.ride_feedback (
      booking_id,
      user_id,
      rider_id,
      rating,
      comment
    )
    VALUES (
      p_booking_id,
      v_user_id,
      v_booking.assigned_rider_id,
      p_rating,
      v_clean_comment
    )
    RETURNING * INTO v_feedback;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION '[CONFLICT] Feedback has already been submitted for this booking.'
        USING ERRCODE = 'P0001';
  END;

  RETURN to_jsonb(v_feedback);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_ride_feedback(uuid, smallint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_ride_feedback(uuid, smallint, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: public.submit_complaint(p_booking_id, p_category, p_description)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_complaint(
  p_booking_id uuid DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid;
  v_caller_rider_id uuid;
  v_clean_category text;
  v_clean_description text;
  v_booking public.bookings%ROWTYPE;
  v_against_rider_id uuid := NULL;
  v_complaint public.complaints%ROWTYPE;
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

  v_clean_category := trim(COALESCE(p_category, ''));
  v_clean_description := trim(COALESCE(p_description, ''));

  IF v_clean_category NOT IN (
       'overcharging',
       'rider_behavior',
       'delay',
       'safety',
       'vehicle_condition',
       'other'
     )
     OR length(v_clean_description) < 10
     OR length(v_clean_description) > 2000
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Valid complaint category and description (10-2000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_booking_id IS NOT NULL THEN
    SELECT *
    INTO v_booking
    FROM public.bookings b
    WHERE b.id = p_booking_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
        USING ERRCODE = 'P0001';
    END IF;

    v_caller_rider_id := public.auth_current_rider_id();

    IF v_booking.user_id IS DISTINCT FROM v_user_id
       AND (v_caller_rider_id IS NULL OR v_booking.assigned_rider_id IS DISTINCT FROM v_caller_rider_id)
    THEN
      RAISE EXCEPTION '[FORBIDDEN] You can only attach complaints to your own bookings.'
        USING ERRCODE = 'P0001';
    END IF;

    v_against_rider_id := CASE
      WHEN v_booking.user_id = v_user_id THEN v_booking.assigned_rider_id
      ELSE NULL
    END;
  END IF;

  INSERT INTO public.complaints (
    booking_id,
    reporter_user_id,
    against_rider_id,
    category,
    description,
    status
  )
  VALUES (
    p_booking_id,
    v_user_id,
    v_against_rider_id,
    v_clean_category,
    v_clean_description,
    'open'
  )
  RETURNING * INTO v_complaint;

  RETURN to_jsonb(v_complaint);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_complaint(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_complaint(uuid, text, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.admin_resolve_fare_dispute(p_booking_id, p_status, p_notes)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_resolve_fare_dispute(
  p_booking_id uuid,
  p_status public.fare_dispute_status,
  p_notes text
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
  v_booking public.bookings%ROWTYPE;
  v_updated_booking public.bookings%ROWTYPE;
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

  v_clean_notes := trim(COALESCE(p_notes, ''));

  IF p_booking_id IS NULL
     OR p_status IS NULL
     OR p_status NOT IN ('under_review', 'resolved')
     OR length(v_clean_notes) < 3
     OR length(v_clean_notes) > 1000
  THEN
    RAISE EXCEPTION '[VALIDATION_ERROR] Booking ID, dispute status (under_review or resolved), and notes (3-1000 characters) are required.'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Booking not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_booking.fare_mismatch AND v_booking.fare_dispute_status = 'none' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Booking has no flagged fare discrepancy.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_booking.fare_dispute_status = p_status
     AND COALESCE(v_booking.fare_dispute_notes, '') = v_clean_notes
  THEN
    RETURN jsonb_build_object(
      'booking', to_jsonb(v_booking),
      'updated', false
    );
  END IF;

  IF v_booking.fare_dispute_status = 'resolved' AND p_status <> 'resolved' THEN
    RAISE EXCEPTION '[INVALID_STATE_TRANSITION] Resolved fare disputes cannot be reopened to under_review.'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.bookings
  SET
    fare_dispute_status = p_status,
    fare_dispute_notes = v_clean_notes,
    fare_dispute_resolved_by = CASE
      WHEN p_status = 'resolved' THEN v_actor_id
      ELSE fare_dispute_resolved_by
    END,
    fare_dispute_resolved_at = CASE
      WHEN p_status = 'resolved' THEN now()
      ELSE fare_dispute_resolved_at
    END
  WHERE id = p_booking_id
  RETURNING * INTO v_updated_booking;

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
    'fare_dispute_updated',
    v_booking.status,
    v_booking.status,
    v_actor_id,
    'admin',
    jsonb_build_object(
      'from_dispute_status', v_booking.fare_dispute_status,
      'to_dispute_status', p_status,
      'notes', v_clean_notes
    )
  );

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'booking.fare_dispute_updated',
    p_entity_type := 'booking',
    p_entity_id := p_booking_id,
    p_before_state := jsonb_build_object(
      'fare_dispute_status', v_booking.fare_dispute_status,
      'fare_dispute_notes', v_booking.fare_dispute_notes,
      'fare_dispute_resolved_by', v_booking.fare_dispute_resolved_by,
      'fare_dispute_resolved_at', v_booking.fare_dispute_resolved_at
    ),
    p_after_state := jsonb_build_object(
      'fare_dispute_status', v_updated_booking.fare_dispute_status,
      'fare_dispute_notes', v_updated_booking.fare_dispute_notes,
      'fare_dispute_resolved_by', v_updated_booking.fare_dispute_resolved_by,
      'fare_dispute_resolved_at', v_updated_booking.fare_dispute_resolved_at
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'booking', to_jsonb(v_updated_booking),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_fare_dispute(uuid, public.fare_dispute_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_fare_dispute(uuid, public.fare_dispute_status, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.admin_update_complaint(p_complaint_id, p_status, p_resolution_notes)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_complaint(
  p_complaint_id uuid,
  p_status public.complaint_status,
  p_resolution_notes text DEFAULT NULL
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
  v_complaint public.complaints%ROWTYPE;
  v_updated_complaint public.complaints%ROWTYPE;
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

  SELECT *
  INTO v_complaint
  FROM public.complaints c
  WHERE c.id = p_complaint_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '[NOT_FOUND] Complaint not found.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_complaint.status = p_status
     AND COALESCE(v_complaint.resolution_notes, '') = COALESCE(v_clean_notes, '')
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
    resolved_by = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN v_actor_id
      ELSE resolved_by
    END,
    resolved_at = CASE
      WHEN p_status IN ('resolved', 'dismissed') THEN now()
      ELSE resolved_at
    END
  WHERE id = p_complaint_id
  RETURNING * INTO v_updated_complaint;

  PERFORM public.write_audit_log(
    p_actor_id := v_actor_id,
    p_actor_role := v_actor_role,
    p_action := 'complaint.status_updated',
    p_entity_type := 'complaint',
    p_entity_id := p_complaint_id,
    p_before_state := jsonb_build_object(
      'status', v_complaint.status,
      'resolution_notes', v_complaint.resolution_notes,
      'resolved_by', v_complaint.resolved_by,
      'resolved_at', v_complaint.resolved_at
    ),
    p_after_state := jsonb_build_object(
      'status', v_updated_complaint.status,
      'resolution_notes', v_updated_complaint.resolution_notes,
      'resolved_by', v_updated_complaint.resolved_by,
      'resolved_at', v_updated_complaint.resolved_at
    ),
    p_reason := v_clean_notes
  );

  RETURN jsonb_build_object(
    'complaint', to_jsonb(v_updated_complaint),
    'updated', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_complaint(uuid, public.complaint_status, text) TO authenticated, service_role;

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

  RAISE NOTICE 'Phase 8 Migration 2 RLS completeness verified across all % public tables.', v_table_count;
END $$;
