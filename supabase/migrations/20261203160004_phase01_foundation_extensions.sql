-- ============================================================================
-- Phase 1: Foundation Extensions & Shared Trigger / Health Functions
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

-- Shared trigger helper to keep updated_at synchronized on mutable tables.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Lightweight diagnostic RPC invoked solely by the `health` Edge Function via service_role.
CREATE OR REPLACE FUNCTION public.backend_health_check()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
  SELECT jsonb_build_object(
    'db_ok', true,
    'postgis_version', extensions.postgis_lib_version(),
    'server_time_utc', now()
  );
$$;

REVOKE ALL ON FUNCTION public.backend_health_check() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backend_health_check() TO service_role;
