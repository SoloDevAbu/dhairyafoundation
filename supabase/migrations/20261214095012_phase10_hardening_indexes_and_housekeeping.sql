-- ============================================================================
-- Phase 10, Migration 3: Operational Indexes, Scheduled Housekeeping &
-- Automated RLS Security Audit Snapshot
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Operational Reporting, Financial & Support Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_donations_captured_at
  ON public.donations (captured_at DESC)
  WHERE status = 'captured';

CREATE INDEX IF NOT EXISTS idx_ride_payments_status_paid_at
  ON public.ride_payments (status, paid_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rider_commission_settlements_status_paid
  ON public.rider_commission_settlements (status, paid_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaints_against_rider_created
  ON public.complaints (against_rider_id, created_at DESC)
  WHERE against_rider_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_blood_requests_created_at
  ON public.blood_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_blood_requests_broadcast_sent
  ON public.blood_requests (broadcast_sent_at DESC)
  WHERE broadcast_sent_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_riders_created_at
  ON public.riders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_riders_commission_due
  ON public.riders (commission_due_paise DESC)
  WHERE commission_due_paise > 0;

CREATE INDEX IF NOT EXISTS idx_bookings_created_at
  ON public.bookings (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at
  ON public.idempotency_keys (expires_at);

-- ----------------------------------------------------------------------------
-- 2. RPC: public.cleanup_expired_backend_state() (service_role ONLY)
--    Purges expired idempotency keys and stale rate-limit windows (> 24h).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_expired_backend_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_deleted_idempotency integer := 0;
  v_deleted_rate_limits integer := 0;
  v_cleaned_at timestamptz := now();
BEGIN
  DELETE FROM public.idempotency_keys
  WHERE expires_at < v_cleaned_at;
  GET DIAGNOSTICS v_deleted_idempotency = ROW_COUNT;

  DELETE FROM public.rate_limits
  WHERE window_start < v_cleaned_at - interval '24 hours';
  GET DIAGNOSTICS v_deleted_rate_limits = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_idempotency_keys', v_deleted_idempotency,
    'deleted_rate_limits', v_deleted_rate_limits,
    'cleaned_at', v_cleaned_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_backend_state() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_backend_state() TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Defensive pg_cron Daily Schedule ('dhairya-cleanup-expired-state')
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_has_pg_cron boolean := false;
  v_job_exists boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM pg_available_extensions
    WHERE name = 'pg_cron'
  ) INTO v_has_pg_cron;

  IF NOT v_has_pg_cron THEN
    RAISE NOTICE 'pg_cron not available in pg_available_extensions; skipping cleanup cron job registration.';
    RETURN;
  END IF;

  BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Could not enable pg_cron extension (%): skipping cleanup cron job registration.', SQLERRM;
    RETURN;
  END;

  IF to_regclass('cron.job') IS NULL THEN
    RAISE NOTICE 'cron.job table not accessible; skipping cleanup cron job registration.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'dhairya-cleanup-expired-state'
  ) INTO v_job_exists;

  IF v_job_exists THEN
    RAISE NOTICE 'pg_cron job dhairya-cleanup-expired-state already exists.';
    RETURN;
  END IF;

  BEGIN
    PERFORM cron.schedule(
      'dhairya-cleanup-expired-state',
      '0 3 * * *',
      'SELECT public.cleanup_expired_backend_state();'
    );
    RAISE NOTICE 'Scheduled pg_cron job dhairya-cleanup-expired-state at 03:00 UTC daily.';
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron cleanup scheduling skipped (%).', SQLERRM;
  END;
END $$;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.backend_security_audit_snapshot() (service_role ONLY)
--    Returns RLS coverage across every ordinary/partitioned table in `public`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.backend_security_audit_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_total_tables integer := 0;
  v_tables_without_rls text[] := ARRAY[]::text[];
BEGIN
  SELECT
    count(*)::integer,
    COALESCE(
      array_agg(c.relname::text ORDER BY c.relname) FILTER (WHERE c.relrowsecurity = false),
      ARRAY[]::text[]
    )
  INTO v_total_tables, v_tables_without_rls
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p');

  RETURN jsonb_build_object(
    'total_public_tables', v_total_tables,
    'tables_without_rls', to_jsonb(v_tables_without_rls),
    'all_rls_enabled', (COALESCE(array_length(v_tables_without_rls, 1), 0) = 0),
    'checked_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.backend_security_audit_snapshot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backend_security_audit_snapshot() TO service_role;

-- ----------------------------------------------------------------------------
-- 5. End-of-Migration 100% RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 10 Migration 3 RLS completeness verified across all % public tables.', v_table_count;
END $$;
