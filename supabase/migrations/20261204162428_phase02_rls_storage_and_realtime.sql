-- ============================================================================
-- Phase 2, Migration 6: RLS Helpers, Policies, Public View, Storage & Realtime
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enable Row Level Security on 100% of Tables in `public`
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.riders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fare_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blood_donors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blood_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 2. Non-Recursive STABLE SECURITY DEFINER RLS Helper Functions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_current_rider_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT r.id
  FROM public.riders r
  JOIN public.profiles p ON p.id = r.user_id
  WHERE r.user_id = auth.uid()
    AND p.account_status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.auth_is_approved_rider()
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
    WHERE r.user_id = auth.uid()
      AND p.account_status = 'active'
      AND r.approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_can_view_rider_location(target_rider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.riders r
      JOIN public.profiles p ON p.id = r.user_id
      WHERE r.id = target_rider_id
        AND r.user_id = auth.uid()
        AND p.account_status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.profiles p ON p.id = b.user_id
      WHERE b.assigned_rider_id = target_rider_id
        AND b.user_id = auth.uid()
        AND p.account_status = 'active'
        AND b.status IN ('accepted', 'arrived_at_pickup', 'in_progress')
    );
$$;

REVOKE ALL ON FUNCTION public.auth_is_active_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.auth_is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.auth_current_rider_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.auth_is_approved_rider() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.auth_can_view_rider_location(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.auth_is_active_user() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_current_rider_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_is_approved_rider() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_can_view_rider_location(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Table RLS Policies (Least Privilege, Explicit Target Roles)
-- ----------------------------------------------------------------------------

-- profiles
CREATE POLICY profiles_select_own_or_admin
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR public.auth_is_admin()
  );

CREATE POLICY profiles_update_own_active
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

-- rider_applications
CREATE POLICY rider_applications_select_own_or_admin
  ON public.rider_applications
  FOR SELECT
  TO authenticated
  USING (
    (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
    OR public.auth_is_admin()
  );

CREATE POLICY rider_applications_insert_own_active
  ON public.rider_applications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- riders
CREATE POLICY riders_select_own_or_admin
  ON public.riders
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.auth_is_admin()
  );

CREATE POLICY riders_update_own_active
  ON public.riders
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

-- rider_documents
CREATE POLICY rider_documents_select_own_or_admin
  ON public.rider_documents
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.riders r
      WHERE r.id = rider_id
        AND r.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

CREATE POLICY rider_documents_insert_own_active
  ON public.rider_documents
  FOR INSERT
  TO authenticated
  WITH CHECK (
    verification_status = 'pending'
    AND verified_by IS NULL
    AND verified_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.riders r
      WHERE r.id = rider_id
        AND r.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- rider_locations (live tracking strictly scoped to active ride passenger, self, or admin)
CREATE POLICY rider_locations_select_scoped
  ON public.rider_locations
  FOR SELECT
  TO authenticated
  USING (public.auth_can_view_rider_location(rider_id));

-- rider_subscriptions
CREATE POLICY rider_subscriptions_select_own_or_admin
  ON public.rider_subscriptions
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.riders r
      WHERE r.id = rider_id
        AND r.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- subscription_payments
CREATE POLICY subscription_payments_select_own_or_admin
  ON public.subscription_payments
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.riders r
      WHERE r.id = rider_id
        AND r.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- donations
CREATE POLICY donations_select_own_or_admin
  ON public.donations
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

-- bookings
CREATE POLICY bookings_select_participant_or_admin
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
    OR (
      assigned_rider_id IS NOT NULL
      AND assigned_rider_id = public.auth_current_rider_id()
    )
  );

-- booking_offers
CREATE POLICY booking_offers_select_participant_or_admin
  ON public.booking_offers
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR rider_id = public.auth_current_rider_id()
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_id
        AND b.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- booking_events
CREATE POLICY booking_events_select_participant_or_admin
  ON public.booking_events
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_id
        AND (
          (b.user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
          OR (
            b.assigned_rider_id IS NOT NULL
            AND b.assigned_rider_id = public.auth_current_rider_id()
          )
        )
    )
  );

-- fare_change_requests
CREATE POLICY fare_change_requests_select_participant_or_admin
  ON public.fare_change_requests
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR requested_by_rider_id = public.auth_current_rider_id()
    OR EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_id
        AND b.user_id = (SELECT auth.uid())
        AND public.auth_is_active_user()
    )
  );

-- ride_feedback
CREATE POLICY ride_feedback_select_participant_or_admin
  ON public.ride_feedback
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
    OR rider_id = public.auth_current_rider_id()
  );

CREATE POLICY ride_feedback_insert_own_completed
  ON public.ride_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = booking_id
        AND b.user_id = (SELECT auth.uid())
        AND b.assigned_rider_id = rider_id
        AND b.status = 'completed'
    )
  );

-- complaints
CREATE POLICY complaints_select_own_or_admin
  ON public.complaints
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (reporter_user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

CREATE POLICY complaints_insert_own_active
  ON public.complaints
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
    AND status = 'open'
    AND resolved_by IS NULL
    AND resolved_at IS NULL
  );

-- blood_donors
CREATE POLICY blood_donors_select_own_or_admin
  ON public.blood_donors
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

CREATE POLICY blood_donors_update_own_active
  ON public.blood_donors
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

-- blood_requests
CREATE POLICY blood_requests_select_own_or_admin
  ON public.blood_requests
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR (user_id = (SELECT auth.uid()) AND public.auth_is_active_user())
  );

-- contact_enquiries
CREATE POLICY contact_enquiries_select_admin
  ON public.contact_enquiries
  FOR SELECT
  TO authenticated
  USING (public.auth_is_admin());

-- device_tokens
CREATE POLICY device_tokens_select_own_active
  ON public.device_tokens
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

CREATE POLICY device_tokens_insert_own_active
  ON public.device_tokens
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

CREATE POLICY device_tokens_update_own_active
  ON public.device_tokens
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

CREATE POLICY device_tokens_delete_own_active
  ON public.device_tokens
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

-- notifications (column-level UPDATE restriction so clients can only mark read_at)
CREATE POLICY notifications_select_own_active
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

CREATE POLICY notifications_update_own_active
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.auth_is_active_user()
  );

REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;

-- service_settings (approved riders & admins can read operational settings; public uses public_service_settings view)
CREATE POLICY service_settings_select_rider_or_admin
  ON public.service_settings
  FOR SELECT
  TO authenticated
  USING (
    public.auth_is_admin()
    OR public.auth_is_approved_rider()
  );

-- audit_logs
CREATE POLICY audit_logs_select_admin
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.auth_is_admin());

-- webhook_events, idempotency_keys, rate_limits: no policies (deny all except service_role)

-- ----------------------------------------------------------------------------
-- 4. Safe Public Service Settings Projection View
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_service_settings
WITH (security_invoker = false)
AS
SELECT
  city_name,
  emergency_phone,
  donation_preset_amounts_paise,
  ngo_80g_registration_number,
  monthly_subscription_amount_paise,
  idle_location_interval_seconds,
  active_ride_location_interval_seconds
FROM public.service_settings
WHERE id = 1;

REVOKE ALL ON public.public_service_settings FROM PUBLIC;
GRANT SELECT ON public.public_service_settings TO anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Private Supabase Storage Buckets & Policies
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'rider-documents',
  'rider-documents',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- rider-documents storage policies
CREATE POLICY rider_documents_storage_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'rider-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.auth_is_admin()
    )
  );

CREATE POLICY rider_documents_storage_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'rider-documents'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- avatars storage policies
CREATE POLICY avatars_storage_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.auth_is_admin()
    )
  );

CREATE POLICY avatars_storage_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY avatars_storage_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY avatars_storage_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND public.auth_is_active_user()
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- ----------------------------------------------------------------------------
-- 6. Supabase Realtime Publication (Minimal Surface, Governed by RLS)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'bookings',
    'booking_offers',
    'fare_change_requests',
    'rider_locations'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 7. Self-Verifying RLS Completeness Assertion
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

  RAISE NOTICE 'RLS completeness verified across all % public tables.', v_table_count;
END $$;
