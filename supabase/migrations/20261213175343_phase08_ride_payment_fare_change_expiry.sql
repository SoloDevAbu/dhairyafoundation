-- ============================================================================
-- Phase 8, Migration 4 (Forward-Only): Expire Pending Fare Change Requests
-- Immediately When a Ride Payment Order is Created, Authorized, or Captured
-- ============================================================================

CREATE OR REPLACE FUNCTION public.expire_pending_fare_change_on_ride_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  UPDATE public.fare_change_requests
  SET
    status = 'expired',
    responded_at = now()
  WHERE booking_id = NEW.booking_id
    AND status = 'pending';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ride_payments_expire_pending_fare_change ON public.ride_payments;
CREATE TRIGGER trg_ride_payments_expire_pending_fare_change
  AFTER INSERT OR UPDATE OF status ON public.ride_payments
  FOR EACH ROW
  WHEN (NEW.status IN ('created', 'authorized', 'captured'))
  EXECUTE FUNCTION public.expire_pending_fare_change_on_ride_payment();

-- ----------------------------------------------------------------------------
-- End-of-Migration RLS Completeness Assertion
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

  RAISE NOTICE 'Phase 8 Migration 4 RLS completeness verified across all % public tables.', v_table_count;
END $$;
