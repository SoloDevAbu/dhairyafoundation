# ADR-004: Dual Authentication (Email + Phone OTP), Server-Side RBAC, and Protected Public Forms

- **Status:** Accepted (Updated per ADR-006)
- **Date:** 2026-12-03 (Revised 2026-12-12)
- **Deciders:** Dhairya Foundation Engineering

## Context

Users and riders may sign up or log in using either **Email + Password** or **Phone + OTP**. The mobile app contains both User Mode and Rider Mode inside a single binary, and the public website exposes unauthenticated enquiry/application/donation forms. Client-side routing checks alone cannot prevent privilege escalation, commission-dues bypass, or form spam.

## Decision

1. **Dual Auth with Unified Profile:** Configure Supabase Auth to support both Email+Password and Phone+OTP. Trigger automatic `profiles` creation on `auth.users` insert and synchronization on `auth.users` email/phone updates, storing normalized `email` and E.164 `phone` fields. Account linking uses Supabase Auth identity linking APIs rather than creating duplicate profile rows.
2. **Server-Side Authority Only:**
   - Never read roles, approval status, or commission dues status from client-modifiable `auth.users.raw_user_meta_data`.
   - Store platform roles (`user`, `admin`) and account status (`active`, `suspended`, `deactivated`) in `profiles` with column-level trigger guards and RLS write restrictions (only service role / admin RPCs can mutate role, status, email, or phone).
   - Store rider operational state (`approval_status`, `is_online`, `unpaid_cash_rides_count`, `commission_due_paise`, `online_earnings_payable_paise`, `is_dues_blocked`) in `riders` protected by column-guard triggers and RLS.
   - Provide stable `SECURITY DEFINER` SQL helper functions (`auth_is_admin()`, `auth_is_approved_rider()`, `auth_is_active_user()`) for consistent, fast RLS evaluation.
3. **Protected Public Form Ingestion:** Unauthenticated public forms (rider application, blood donor enquiry, blood request, contact enquiry, public donation order initiation) submit through dedicated Supabase Edge Functions enforcing Zod validation, anti-bot token verification (Cloudflare Turnstile, configurable bypass only in `APP_ENV=local`), and PostgreSQL-backed rate limiting—rather than permitting raw anonymous `INSERT` via PostgREST.

## Rationale

- Prevents horizontal and vertical privilege escalation and prevents blocked riders from clearing their own cash-ride dues even if they tamper with mobile app state or invoke Supabase REST endpoints directly.
- Protects the NGO database and SMS budget from bot floods on public website forms without forcing citizens in an emergency to create an account first.

## Consequences

- All RLS policies remain clean and auditable by delegating role checks to indexed helper functions.
- Automated tests must explicitly verify privilege escalation denial (e.g., regular user attempting to self-approve as rider, self-promote to admin, reset their own commission dues, or read another rider's documents/location).
