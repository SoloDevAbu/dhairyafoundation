# Phase 2 Tasks — Database Architecture, Security & RLS

> **Historical baseline · Phase 02.** Extend RLS, booking constraints and entities in 12–17. Preserve legacy schema history. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-02-database-and-security.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md` (with Addendum A), `docs/api-contracts.md` (with Addendum A), `docs/decisions/001–005`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, and `specs/phase-02-database-and-security.md`.
2. **Execute Sequentially:** Complete Tasks `2.1` through `2.10` in order. Never edit Phase 1's existing migration file.
3. **Auto-Verify Every Task:** Run the verification commands immediately after each task and fix any issues before moving on.
4. **Update Status Live:** Update `[ ]` to `[x]` in the Progress Tracker below as each task passes verification.
5. **Final Audit & Direct Report:** After Task `2.10` passes, output the filled **Phase 2 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 2.1:** Create Migration 1 — Custom Enums, `profiles`, Auth Provisioning Trigger, `audit_logs` & `service_settings`
- [x] **Task 2.2:** Create Migration 2 — `rider_applications`, `riders`, `rider_documents` & PostGIS `rider_locations`
- [x] **Task 2.3:** Create Migration 3 — `rider_subscriptions`, `subscription_payments` & `donations` (with 80G Constraints)
- [x] **Task 2.4:** Create Migration 4 — `bookings`, `booking_offers`, `booking_events`, `fare_change_requests`, `ride_feedback` & `complaints`
- [x] **Task 2.5:** Create Migration 5 — `blood_donors`, `blood_requests`, `contact_enquiries`, `device_tokens`, `notifications` & Reliability Tables
- [x] **Task 2.6:** Create Migration 6 — RLS Helper Functions, 100% Table RLS Policies, Storage Buckets & Realtime Publication
- [x] **Task 2.7:** Populate Idempotent Development Seed (`supabase/seed.sql`) & Verify `pnpm supabase:reset`
- [x] **Task 2.8:** Update `@workspace/shared` Constants/Schemas (`donations`, `panSchema`, `sms`) & Regenerate DB Types (`pnpm db:types`)
- [x] **Task 2.9:** Implement Comprehensive Database, State Machine, 80G & RLS Security Integration Tests
- [x] **Task 2.10:** Run Full `pnpm backend:verify`, Boundary Audit & Deliver Phase 2 Completion Report

---

## Detailed Task Breakdown

### Task 2.1 — Migration 1: Custom Enums, `profiles`, Auth Trigger, `audit_logs` & `service_settings`

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 1); `docs/database-design.md` §2, §3.1, §3.8
- **Dependencies:** Phase 1 complete
- **Expected Files Affected:**
  - `supabase/migrations/<ts1>_phase02_enums_and_identity.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_enums_and_identity`.
  2. Create all 19 enums idempotently (`user_role`, `account_status`, `rider_approval_status`, `rider_document_type`, `document_verification_status`, `subscription_status`, `payment_status`, `donation_status`, `booking_status`, `offer_status`, `fare_change_status`, `fare_dispute_status`, `blood_group`, `blood_request_urgency`, `blood_request_status`, `complaint_status`, `device_platform`, `notification_delivery_status`, `sms_delivery_status`).
  3. Create `public.profiles` (including `blood_alert_opt_in boolean NOT NULL DEFAULT true`), `set_updated_at()` trigger, and `guard_profile_protected_columns()` trigger protecting `role`, `account_status`, and `status_reason`.
  4. Create `public.handle_new_user()` (`SECURITY DEFINER SET search_path = public, pg_temp`) and attach `AFTER INSERT ON auth.users` trigger so every new Email or Phone OTP user automatically gets a normalized `profiles` row.
  5. Create `public.audit_logs`, `guard_audit_logs_immutable()` trigger denying `UPDATE`/`DELETE`, and `public.write_audit_log(...)` helper function.
  6. Create singleton `public.service_settings` (`id = 1`, including `donation_preset_amounts_paise`, `ngo_80g_registration_number`, `ngo_pan`, `auto_broadcast_blood_requests`).
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly with zero SQL errors.

---

### Task 2.2 — Migration 2: `rider_applications`, `riders`, `rider_documents` & `rider_locations`

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 2); `docs/database-design.md` §3.2, §3.3
- **Dependencies:** Task 2.1
- **Expected Files Affected:**
  - `supabase/migrations/<ts2>_phase02_riders_and_locations.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_riders_and_locations`.
  2. Create `public.rider_applications`, `public.riders`, `public.rider_documents`, and `public.rider_locations`.
  3. Attach `set_updated_at()` triggers and `guard_rider_protected_columns()` trigger on `public.riders`.
  4. Add `BEFORE INSERT OR UPDATE` trigger on `public.rider_locations` synchronizing `location = extensions.ST_SetSRID(extensions.ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::extensions.geography` whenever `latitude`/`longitude` are provided so scalar and PostGIS columns never drift.
  5. Create `GIST` index on `rider_locations(location)` and `updated_at DESC` index.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly.

---

### Task 2.3 — Migration 3: `rider_subscriptions`, `subscription_payments` & `donations` (80G)

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 3); `docs/database-design.md` §3.4 & Addendum A
- **Dependencies:** Task 2.2
- **Expected Files Affected:**
  - `supabase/migrations/<ts3>_phase02_subscriptions_and_donations.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_subscriptions_and_donations`.
  2. Create `public.rider_subscriptions` with partial unique index `idx_rider_subscriptions_one_open`.
  3. Create `public.subscription_payments`.
  4. Create sequence `public.donation_receipt_seq` and table `public.donations` with PAN regex check and `donations_80g_required_fields_chk` constraint enforcing mandatory legal name, PAN, postal address, and email/phone when `requires_80g = true`.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly.

---

### Task 2.4 — Migration 4: `bookings`, `booking_offers`, `booking_events`, `fare_change_requests`, `ride_feedback` & `complaints`

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 4); `docs/database-design.md` §3.5, §3.6
- **Dependencies:** Task 2.2
- **Expected Files Affected:**
  - `supabase/migrations/<ts4>_phase02_bookings_fares_and_feedback.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_bookings_fares_and_feedback`.
  2. Create `public.bookings`, `public.booking_offers`, `public.booking_events`, `public.fare_change_requests`, `public.ride_feedback`, and `public.complaints`.
  3. Add all partial unique indexes (`idx_bookings_one_active_per_rider`, `idx_bookings_one_active_per_user`, `idx_fare_change_one_pending_per_booking`) and operational indexes.
  4. Add `BEFORE INSERT OR UPDATE` trigger on `public.bookings` to sync `pickup_location` and `destination_location` PostGIS geography from `pickup_lat/lng` and `destination_lat/lng`.
  5. Add `enforce_booking_state_machine()` `BEFORE UPDATE` trigger enforcing the exact allowed transition matrix in `docs/database-design.md` §3.5 and setting lifecycle timestamps (`accepted_at`, `arrived_at`, `started_at`, `completed_at`, `cancelled_at`).
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly.

---

### Task 2.5 — Migration 5: `blood_donors`, `blood_requests`, `contact_enquiries`, `device_tokens`, `notifications` & Reliability Tables

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 5); `docs/database-design.md` §3.7, §3.8 & Addendum A
- **Dependencies:** Task 2.1
- **Expected Files Affected:**
  - `supabase/migrations/<ts5>_phase02_blood_notifications_and_infra.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_blood_notifications_and_infra`.
  2. Create `public.blood_donors` and `public.blood_requests` (including `broadcast_sent_at` and `notified_users_count`).
  3. Create `public.contact_enquiries` (with `CHECK (phone IS NOT NULL OR email IS NOT NULL)`).
  4. Create `public.device_tokens` and `public.notifications` (with both `fcm_status`/`fcm_error` and `sms_status`/`sms_error`/`sms_provider_message_id`).
  5. Create `public.webhook_events` (`UNIQUE (provider, event_id)`), `public.idempotency_keys` (`UNIQUE (actor_id, scope, idempotency_key)`), and `public.rate_limits`.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly.

---

### Task 2.6 — Migration 6: RLS Helper Functions, 100% Table RLS Policies, Storage Buckets & Realtime

- **Spec Reference:** `specs/phase-02-database-and-security.md` §4 (Item 6), §5.1; `docs/database-design.md` §4, §5, §6 & Addendum A
- **Dependencies:** Tasks 2.1–2.5
- **Expected Files Affected:**
  - `supabase/migrations/<ts6>_phase02_rls_storage_and_realtime.sql`
- **Implementation Requirements:**
  1. Generate migration via `supabase migration new phase02_rls_storage_and_realtime`.
  2. Enable Row Level Security on **every table** in `public` (`ALTER TABLE public.<name> ENABLE ROW LEVEL SECURITY;`).
  3. Create non-recursive `STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp` helper functions:
     - `public.auth_is_active_user()`
     - `public.auth_is_admin()`
     - `public.auth_current_rider_id()`
     - `public.auth_is_approved_rider()`
     - `public.auth_can_view_rider_location(uuid)`
  4. Implement all RLS policies per `docs/database-design.md` §4.2 and Addendum A (including `donations`, `blood_donors`, `blood_requests`, `rider_locations`, `bookings`, `audit_logs`, etc.).
  5. Create safe `public.public_service_settings` view (and grant `SELECT` to `anon, authenticated`) exposing only non-sensitive public fields (`city_name`, `emergency_phone`, `donation_preset_amounts_paise`, `ngo_80g_registration_number`, `monthly_subscription_amount_paise`, `idle_location_interval_seconds`, `active_ride_location_interval_seconds`).
  6. Configure private Storage buckets `rider-documents` (5 MiB) and `avatars` (2 MiB) plus `storage.objects` RLS policies for owner folder isolation (`{auth.uid()}/...`) and admin read access.
  7. Add `bookings`, `booking_offers`, `fare_change_requests`, and `rider_locations` to `supabase_realtime` publication.
  8. End the migration with an automated `DO $$` check asserting zero tables in `public` have `relrowsecurity = false`.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly and the end-of-migration RLS completeness assertion passes.

---

### Task 2.7 — Populate Idempotent Seed (`supabase/seed.sql`)

- **Spec Reference:** `specs/phase-02-database-and-security.md` §3.1 (Item 7)
- **Dependencies:** Task 2.6
- **Expected Files Affected:**
  - `supabase/seed.sql`
- **Implementation Requirements:**
  1. Update `supabase/seed.sql` to idempotently insert the singleton `public.service_settings` row (`id = 1`) using `INSERT INTO public.service_settings (...) VALUES (...) ON CONFLICT (id) DO NOTHING;` with realistic single-city defaults (Silchar coordinates `24.8333, 92.7789`, `service_radius_meters = 25000`, `initial_matching_radius_meters = 5000`, `max_matching_radius_meters = 15000`, `offer_batch_size = 3`, `max_offer_waves = 3`, `offer_timeout_seconds = 45`, `location_stale_seconds = 60`, `donation_preset_amounts_paise = ARRAY[50000, 100000, 250000, 500000]`, `emergency_phone = '+910000000000'`).
  2. Verify running `supabase db reset` multiple times produces zero duplicate/conflict errors.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset && pnpm supabase:reset
  ```
- **Completion Criteria:** Repeated `pnpm supabase:reset` succeeds idempotently.

---

### Task 2.8 — Update `@workspace/shared` Constants/Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-02-database-and-security.md` §3.1 (Item 8), §6 (Items 3–4)
- **Dependencies:** Task 2.7
- **Expected Files Affected:**
  - `packages/shared/src/constants/domain.ts` (add `DONATION_STATUSES`, `SMS_DELIVERY_STATUSES`, `DEFAULT_DONATION_PRESETS_PAISE`, `BLOOD_DONATION_COOLDOWN_DAYS: 90`)
  - `packages/shared/src/schemas/primitives.ts` (add `panSchema` regex `^[A-Z]{5}[0-9]{4}[A-Z]{1}$` with uppercase transform, `donationAmountPaiseSchema` `100..100000000`)
  - `packages/shared/src/__tests__/primitives.test.ts` (add unit tests for `panSchema` and `donationAmountPaiseSchema`)
  - `packages/shared/src/types/database.types.ts` (auto-generated via `pnpm db:types`)
- **Implementation Requirements:**
  1. Add `DONATION_STATUSES`, `SMS_DELIVERY_STATUSES`, `DEFAULT_DONATION_PRESETS_PAISE`, `panSchema`, and `donationAmountPaiseSchema` to `@workspace/shared`.
  2. Run `pnpm db:types` so `database.types.ts` reflects all 22 tables, 19 enums, and `public_service_settings`.
  3. Add unit tests for `panSchema` and `donationAmountPaiseSchema`.
- **Verification Commands:**
  ```bash
  pnpm db:types
  pnpm backend:typecheck
  pnpm backend:test:unit
  ```
- **Completion Criteria:** Types regenerate cleanly and all unit/parity tests pass.

---

### Task 2.9 — Implement Automated Database, State Machine, 80G & RLS Security Tests

- **Spec Reference:** `specs/phase-02-database-and-security.md` §5.2
- **Dependencies:** Task 2.8
- **Expected Files Affected:**
  - `supabase/tests/integration/database_rls.test.ts`
- **Implementation Requirements:**
  Create an automated Deno integration test suite (`supabase/tests/integration/database_rls.test.ts`) using local Supabase Auth admin helpers to provision test users (`userA`, `userB`, `riderUser`, `adminUser`) and verify all 5 security domains from `specs/phase-02-database-and-security.md` §5.2:
  1. Profile auto-creation on signup, own-profile isolation, and `guard_profile_protected_columns()` blocking `role` / `account_status` self-escalation.
  2. Rider protected-column denial AND `rider_locations` RLS privacy lifecycle (denied before booking acceptance -> allowed while booking is `accepted`/`arrived_at_pickup`/`in_progress` -> immediately denied again once `completed` or `cancelled_by_user`).
  3. Booking partial unique indexes (blocking >1 active booking per user or >1 active ride per rider) and `enforce_booking_state_machine()` rejecting invalid transitions (e.g., `requested` -> `completed`, `completed` -> `in_progress`).
  4. `donations` Section 80G constraint (`requires_80g = true` rejected without PAN/address/name/contact; accepted with valid PAN `ABCDE1234F`; `requires_80g = false` accepted without PAN) and `anon` read denial on private tables.
  5. `audit_logs` immutability (admin `UPDATE`/`DELETE` blocked) and `rider-documents` Storage bucket folder isolation (`userB` blocked from `userA`'s folder; `adminUser` allowed to read).
- **Verification Commands:**
  ```bash
  pnpm backend:test:integration
  ```
- **Completion Criteria:** All Phase 1 and Phase 2 integration tests pass with 0 failures and clean up test users/storage objects afterward.

---

### Task 2.10 — Run Full `pnpm backend:verify`, Boundary Audit & Final Report

- **Spec Reference:** `specs/phase-02-database-and-security.md` §6
- **Dependencies:** Tasks 2.1–2.9
- **Expected Files Affected:**
  - `tasks/phase-02.md` (mark all checkboxes `[x]`)
- **Implementation Requirements:**
  1. Run `pnpm backend:verify` end-to-end.
  2. Verify zero files inside `apps/web/`, `apps/mobile/`, or `packages/ui/` were created, modified, or deleted.
  3. Update all checkboxes in `tasks/phase-02.md`.
  4. Deliver the completed **Phase 2 Completion Report** below directly to the user.
- **Verification Commands:**
  ```bash
  pnpm backend:verify
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** `pnpm backend:verify` exits `0`, boundary check outputs `BOUNDARY CLEAN`, and final report is delivered.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 2 Completion Report — Database Architecture, Security & RLS

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 10 / 10
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Migrations & Files Created / Modified

- `supabase/migrations/...` (list all 6 Phase 2 migration files)
- `supabase/seed.sql`
- `packages/shared/...`
- `supabase/tests/integration/database_rls.test.ts`

## 3. Automated Verification Results

| Check                          | Command                         | Result    | Summary                         |
| :----------------------------- | :------------------------------ | :-------- | :------------------------------ |
| Full DB Reset + RLS Assertion  | `pnpm supabase:reset`           | PASS/FAIL | All 22 tables RLS-enabled       |
| DB Type Generation             | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts` |
| Shared & Deno Typecheck        | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                        |
| Unit & Parity Tests            | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed              |
| RLS, 80G & State Machine Tests | `pnpm backend:test:integration` | PASS/FAIL | X passed, 0 failed              |
| Master Pipeline                | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                     |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any technical details or blockers encountered.

## 5. Readiness for Phase 3

- Confirm Phase 2 schema, RLS, Storage, and Realtime foundations are verified and ready for Phase 3 (Authentication, Session Context & Account Status Controls).
```
