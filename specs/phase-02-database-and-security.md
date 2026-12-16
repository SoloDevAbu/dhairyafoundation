# Phase 2 Specification — Database Architecture, Security & RLS

> **Historical baseline · Phase 02.** Extend RLS, booking constraints and entities in 12–17. Preserve legacy schema history. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 02 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1 Complete (`specs/phase-01-backend-foundation.md`), `docs/architecture.md`, `docs/database-design.md` (including Addendum A), `docs/api-contracts.md`, `docs/decisions/001–005`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete, production-grade PostgreSQL + PostGIS database schema, domain constraints, indexes, state-machine triggers, column-protection guards, immutable audit logging foundations, Row Level Security (RLS) helper functions and policies across 100% of tables, private Storage buckets and policies, initial `service_settings` seed data, updated TypeScript types in `@workspace/shared`, and an automated SQL/RLS security test suite.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify the already-applied Phase 1 migration (`*_phase01_foundation_extensions.sql`). Add new timestamped migration file(s) in `supabase/migrations/`.
3. **No Forbidden Infrastructure:** Use strictly PostgreSQL, PostGIS, Supabase Auth, Supabase Storage, and Supabase Realtime. Do not introduce external databases, queues, or servers.
4. **Generated Types Only:** Never hand-edit `packages/shared/src/types/database.types.ts` — always regenerate it via `pnpm db:types`.

---

## 3. Scope

### 3.1 In Scope

1. **Custom PostgreSQL Enums:** All 19 domain enums defined in `docs/database-design.md` §2 and Addendum A.
2. **Complete Domain Schema (22 Tables + Sequence):**
   - Identity: `profiles` (plus `auth.users` auto-provisioning trigger `handle_new_user()`).
   - Rider Onboarding & Operations: `rider_applications`, `riders`, `rider_documents`, `rider_locations` (single-row PostGIS point + `GIST` index).
   - Subscriptions & Donations: `rider_subscriptions`, `subscription_payments`, `donations` (with `donation_receipt_seq` and Section 80G constraints).
   - Ambulance Dispatch & Fare Accountability: `bookings`, `booking_offers`, `booking_events`, `fare_change_requests`.
   - Quality & Support: `ride_feedback`, `complaints`.
   - Blood Donation & Public Enquiries: `blood_donors`, `blood_requests` (with emergency broadcast tracking), `contact_enquiries`.
   - Platform, Notifications & Reliability: `device_tokens`, `notifications` (with FCM + SMS delivery status), `service_settings` (singleton row `id = 1`), `audit_logs` (immutable), `webhook_events`, `idempotency_keys`, `rate_limits`.
3. **Database Triggers & Invariant Guards:**
   - `set_updated_at()` attached to every table with `updated_at`.
   - `handle_new_user()` trigger on `auth.users` creating normalized `profiles` rows.
   - `guard_profile_protected_columns()` preventing non-admin/non-service writes to `role`, `account_status`, `status_reason`.
   - `guard_rider_protected_columns()` preventing riders from modifying `approval_status`, `approved_by`, `approved_at`, `subscription_status`, `subscription_valid_until`.
   - `enforce_booking_state_machine()` trigger validating allowed `booking_status` transitions, setting lifecycle timestamps (`accepted_at`, `arrived_at`, `started_at`, `completed_at`, `cancelled_at`), and recording `booking_events`.
   - `guard_audit_logs_immutable()` trigger denying `UPDATE` and `DELETE` on `audit_logs`.
   - `write_audit_log(...)` internal SQL helper function for Phase 3–10 admin RPCs.
4. **Row Level Security (RLS):**
   - `ENABLE ROW LEVEL SECURITY` on every single table in `public`.
   - Non-recursive `STABLE SECURITY DEFINER` helper functions (`auth_is_active_user()`, `auth_is_admin()`, `auth_current_rider_id()`, `auth_is_approved_rider()`, `auth_can_view_rider_location(uuid)`).
   - Explicit least-privilege policies matching `docs/database-design.md` §4.2 and Addendum A.
   - Safe public/user views or RPCs where column-level redaction is needed (e.g., `public_service_settings` view exposing safe public settings without internal admin fields).
5. **Supabase Storage Buckets & Policies:**
   - `rider-documents` (private, 5 MiB limit, allowed MIME types: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`).
   - `avatars` (private/authenticated, 2 MiB limit, allowed MIME types: `image/jpeg`, `image/png`, `image/webp`).
   - Storage object RLS policies scoping uploads/reads to `{auth.uid()}/...` for owners and full read access for `auth_is_admin()`.
6. **Realtime Publication Setup:**
   - Add `bookings`, `booking_offers`, `fare_change_requests`, and `rider_locations` to `supabase_realtime` publication (governed by RLS).
7. **Idempotent Development Seed (`supabase/seed.sql`):**
   - Seeds the singleton `service_settings` (`id = 1`) row with sensible single-city defaults (e.g., Silchar city center coordinates, 25 km service radius, 5 km initial / 15 km max matching radius, 45s offer timeout, 60s location staleness, preset donation amounts `[50000, 100000, 250000, 500000]`, emergency phone placeholder) using `ON CONFLICT (id) DO NOTHING`.
8. **Shared Constants & Generated DB Types (`@workspace/shared`):**
   - Regenerate `database.types.ts` via `pnpm db:types` and add donation status / SMS status constants & schemas (`panSchema`, `donationAmountSchema`) in `@workspace/shared`.
9. **Automated Database & RLS Security Test Suite:**
   - Integration tests running against local Supabase proving RLS isolation, privilege-escalation denial, location privacy, state machine enforcement, 80G constraints, and storage bucket access rules.

### 3.2 Explicit Out of Scope (Deferred to Phases 3–10)

- Edge Functions for public forms, Razorpay checkout/webhooks, booking dispatch, or FCM/SMS sending (Phases 4–9).
- Complex business RPCs such as `accept_booking_offer`, `create_booking_and_dispatch_wave`, `process_expired_booking_offers`, or `pg_cron` job scheduling (Phase 6).
- Admin analytics queries (Phase 10).

---

## 4. Detailed Migration & Schema Requirements

Organize Phase 2 migrations cleanly into logical, sequential forward-only files so each migration is easy to audit and debug:

1. **`<ts1>_phase02_enums_and_identity.sql`**
   - Creates all 19 custom PostgreSQL enums safely (`DO $$ BEGIN CREATE TYPE ... EXCEPTION WHEN duplicate_object THEN NULL; END $$;`). - Creates `public.profiles` (including `blood_alert_opt_in boolean NOT NULL DEFAULT true`), `set_updated_at()` trigger, `guard_profile_protected_columns()` trigger, and `handle_new_user()` trigger on `auth.users` (normalizing `email` with `lower(trim(...))` and `phone` with leading `+` if missing). - Creates `public.audit_logs`, `guard_audit_logs_immutable()` trigger, and `public.write_audit_log(...)` security-definer helper. - Creates `public.service_settings` (singleton `id = 1`, including `donation_preset_amounts_paise`, `ngo_80g_registration_number`, `ngo_pan`, `auto_broadcast_blood_requests`). 2. **`<ts2>_phase02_riders_and_locations.sql`** - Creates `public.rider_applications`, `public.riders`, `public.rider_documents`, and `public.rider_locations`. - Adds `guard_rider_protected_columns()` trigger on `public.riders`. - Adds PostGIS `GIST` index on `rider_locations(location)` and `updated_at DESC` index. - Adds check constraints ensuring `rider_locations.location` matches `(longitude, latitude)` or is populated via trigger/default. 3. **`<ts3>_phase02_subscriptions_and_donations.sql`** - Creates `public.rider_subscriptions` (with partial unique index `idx_rider_subscriptions_one_open`), `public.subscription_payments`, `public.donation_receipt_seq`, and `public.donations` (with `donations_80g_required_fields_chk` constraint). 4. **`<ts4>_phase02_bookings_fares_and_feedback.sql`** - Creates `public.bookings`, `public.booking_offers`, `public.booking_events`, `public.fare_change_requests`, `public.ride_feedback`, and `public.complaints`. - Adds partial unique indexes: - `idx_bookings_one_active_per_rider` - `idx_bookings_one_active_per_user` - `idx_fare_change_one_pending_per_booking` - Adds `enforce_booking_state_machine()` `BEFORE UPDATE` trigger on `public.bookings` enforcing the exact transition matrix in `docs/database-design.md` §3.5 and auto-populating lifecycle timestamps (`accepted_at`, `arrived_at`, `started_at`, `completed_at`, `cancelled_at`). 5. **`<ts5>_phase02_blood_notifications_and_infra.sql`** - Creates `public.blood_donors`, `public.blood_requests` (with `broadcast_sent_at` and `notified_users_count`), `public.contact_enquiries`, `public.device_tokens`, `public.notifications` (with `fcm_status` and `sms_status`), `public.webhook_events`, `public.idempotency_keys`, and `public.rate_limits`. 6. **`<ts6>_phase02_rls_storage_and_realtime.sql`** - Enables `ROW LEVEL SECURITY` on all 22 tables in `public` (and includes an assertion block at the end of the migration that raises an exception if ANY table in `public` has `relrowsecurity = false`!). - Creates non-recursive `STABLE SECURITY DEFINER` helper functions: - `public.auth_is_active_user()` - `public.auth_is_admin()` - `public.auth_current_rider_id()` - `public.auth_is_approved_rider()` - `public.auth_can_view_rider_location(uuid)` - Creates all RLS policies per `docs/database-design.md` §4.2 and Addendum A. - Creates `public.public_service_settings` view (`security_invoker = false` or safe read policy) exposing only non-sensitive public configuration (`city_name`, `emergency_phone`, `donation_preset_amounts_paise`, `ngo_80g_registration_number`, `monthly_subscription_amount_paise`, `idle_location_interval_seconds`, `active_ride_location_interval_seconds`). - Creates Storage buckets `rider-documents` and `avatars` (`INSERT INTO storage.buckets ... ON CONFLICT (id) DO UPDATE ...`) and configures `storage.objects` RLS policies. - Configures `supabase_realtime` publication for `bookings`, `booking_offers`, `fare_change_requests`, and `rider_locations`. --- ## 5. Security & Verification Requirements ### 5.1 Self-Verifying RLS Assertion in SQL Migration `<ts6>` MUST end with a `DO $$` verification block checking `pg_class` + `pg_namespace` so `supabase db reset` immediately fails if any table in `public` was accidentally created without RLS enabled.

### 5.2 Automated Security & Schema Test Suite (`supabase/tests/integration/database_rls.test.ts`)

Must test against live local Supabase using distinct JWT sessions (`anon`, `userA`, `userB`, `riderUser`, `suspendedUser`, `adminUser`) created via service-role admin auth APIs:

1. **Profile Auto-Provisioning & Column Guard:**
   - Creating an auth user automatically creates a `profiles` row with `role = 'user'`, `account_status = 'active'`.
   - `userA` can update own `full_name` and `blood_alert_opt_in`, and can read own `profiles` row.
   - `userA` CANNOT read `userB`'s profile.
   - `userA` attempting `UPDATE profiles SET role = 'admin'` or `account_status = 'suspended'` FAILS with permission/trigger error.
2. **Rider Privilege & Location Privacy:**
   - Unapproved rider cannot set `approval_status = 'approved'` or `subscription_status = 'active'`.
   - `userA` CANNOT read `rider_locations` when no booking exists or while booking is only `requested`/`offering`.
   - Once booking is `accepted` and assigned to `riderUser`, `userA` CAN read `rider_locations` for `riderUser` (and NOT for other riders).
   - Once booking transitions to `completed` or `cancelled_by_user`, `userA` can NO LONGER read `rider_locations` for `riderUser`.
3. **Booking Concurrency & State Machine Invariants:**
   - Database partial unique index rejects creating a second active booking for the same `userA` or assigning a second active booking to the same `riderUser`.
   - Invalid status transition (e.g., `requested` directly to `completed`, or `completed` back to `in_progress`) is rejected by `enforce_booking_state_machine()`.
4. **Donations & Section 80G Constraints:**
   - Inserting a donation with `requires_80g = true` and missing `donor_pan` or `donor_address` is rejected by `donations_80g_required_fields_chk`.
   - Inserting a donation with `requires_80g = true` and valid PAN (`ABCDE1234F`), name, address, and email succeeds.
   - Inserting a donation with `requires_80g = false` and no PAN succeeds.
   - `anon` cannot query `donations`, `blood_donors`, `blood_requests`, `contact_enquiries`, or `audit_logs` directly.
5. **Audit Log Immutability & Storage Security:**
   - Even `adminUser` cannot `UPDATE` or `DELETE` rows in `audit_logs`.
   - `userA` can upload to `rider-documents/{userA_id}/driving_license/test.pdf` and read it, but `userB` receives a forbidden/not-found error attempting to read or upload into `userA`'s folder, while `adminUser` can read `userA`'s uploaded document.

---

## 6. Acceptance Criteria (Definition of Done)

Phase 2 is **complete** when ALL criteria below pass automatically:

1. `pnpm supabase:reset` applies all Phase 1 + Phase 2 migrations and `supabase/seed.sql` cleanly with exit code `0`.
2. Every table in `public` has RLS enabled (verified by SQL migration assertion and tests).
3. `pnpm db:types` regenerates `packages/shared/src/types/database.types.ts` containing all 22 tables and 19 enums with zero manual edits.
4. `@workspace/shared` exports updated domain constants (`DONATION_STATUSES`, `SMS_DELIVERY_STATUSES`) and Zod schemas (`panSchema`, `donationAmountSchema`), passing typecheck and unit tests.
5. `pnpm backend:verify` executes all unit, parity, and Phase 1 + Phase 2 database/RLS integration tests with exit code `0`.
6. Repository boundary audit confirms **zero** modified/created/deleted files under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
