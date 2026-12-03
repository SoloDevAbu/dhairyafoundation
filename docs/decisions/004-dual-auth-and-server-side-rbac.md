# ADR-004: Dual Authentication (Email + Phone OTP), Server-Side RBAC, and Protected Public Forms

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Dhairya Foundation Engineering

## Context

Users and riders may sign up or log in using either **Email + Password** or **Phone + OTP**. The mobile app contains both User Mode and Rider Mode inside a single binary, and the public website exposes unauthenticated enquiry/application forms. Client-side routing checks alone cannot prevent privilege escalation or form spam.

## Decision

1. **Dual Auth with Unified Profile:** Configure Supabase Auth to support both Email+Password and Phone+OTP. Trigger automatic `profiles` creation on `auth.users` insert, storing normalized `email` and E.164 `phone` fields. Account linking uses Supabase Auth identity linking APIs rather than creating duplicate profile rows.
2. **Server-Side Authority Only:**
   - Never read roles or approval status from client-modifiable `auth.users.raw_user_meta_data`.
   - Store platform roles (`user`, `admin`) and account status (`active`, `suspended`, `deactivated`) in `profiles` with column-level/RLS write restrictions (only service role / admin RPCs can mutate role or status).
   - Store rider status (`approval_status`, `is_online`, `subscription_status`) in dedicated tables protected by RLS.
   - Provide stable `SECURITY DEFINER` SQL helper functions (`is_admin()`, `is_approved_rider()`, `is_active_account()`) for consistent, fast RLS evaluation.
3. **Protected Public Form Ingestion:** Unauthenticated public forms (rider application, blood donor enquiry, blood request) submit through dedicated Supabase Edge Functions enforcing Zod validation, anti-bot token verification (Cloudflare Turnstile, configurable bypass for local/CI tests), and database-backed rate limiting—rather than permitting raw anonymous `INSERT` via PostgREST.

## Rationale

- Prevents horizontal and vertical privilege escalation even if a user tampers with mobile app state or invokes Supabase REST endpoints directly with the anon key.
- Protects the NGO database from bot floods on public website forms without forcing citizens in an emergency to create an account first.

## Consequences

- All RLS policies remain clean and auditable by delegating role checks to indexed helper functions.
- Automated tests must explicitly verify privilege escalation denial (e.g., regular user attempting to self-approve as rider, self-promote to admin, or read another rider's documents/location).
