# Phase 9 Tasks — Blood Donation, Public Enquiries, Emergency SMS + Push Broadcasts & FCM Notifications

> **Historical baseline · Phase 09.** Extend delivery for requests and reminders in 15–18. Preserve blood and SMS behavior. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-09-blood-donation-and-notifications.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/004`, `docs/decisions/005`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-09-blood-donation-and-notifications.md`.
2. **Execute Sequentially:** Complete Tasks `9.1` through `9.10` in order. Never edit Phase 1–8 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `9.10` passes, output the filled **Phase 9 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 9.1:** Create Phase 9 Migration 1 — Device Token, Notification Read & Emergency Blood Recipient Resolution RPCs
- [x] **Task 9.2:** Create Phase 9 Migration 2 — Audited Admin Blood Donor, Blood Request & Contact Enquiry RPCs
- [x] **Task 9.3:** Add `@workspace/shared` Blood & Notification Schemas (`blood-notifications.ts`) + Regenerate DB Types (`pnpm db:types`)
- [x] **Task 9.4:** Implement Shared Notification Runtime (`_shared/fcm.ts`, `_shared/sms.ts`, `_shared/notifications.ts`, `_shared/env.ts` guards) & Update `supabase/.env.example`
- [x] **Task 9.5:** Implement Five Phase 9 Edge Functions (`public-blood-donor-register`, `public-blood-request`, `admin-broadcast-blood-request`, `public-contact-enquiry`, `dispatch-notification`) + Update `supabase/config.toml`
- [x] **Task 9.6:** Wire Non-Blocking Push Notifications into Existing Phase 6–8 Edge Functions (`create-booking`, `respond-booking-offer`, `cancel-booking`, `admin-assign-rider`, `update-ride-status`, `request-fare-change`, `respond-fare-change`)
- [x] **Task 9.7:** Write Unit Tests for `@workspace/shared` Phase 9 Schemas & Deno `_shared/fcm.ts`, `_shared/sms.ts`, `_shared/notifications.ts`
- [x] **Task 9.8:** Configure Local `FCM_MOCK_MODE=true` & `SMS_MOCK_MODE=true` in Integration Runner + Write End-to-End Integration Tests (`blood_and_notifications.test.ts`)
- [x] **Task 9.9:** Verify `pnpm backend:verify` End-to-End Across Phases 1–9
- [x] **Task 9.10:** Perform Backend-Only Boundary Audit & Deliver Phase 9 Completion Report

---

## Detailed Task Breakdown

### Task 9.1 — Migration 1: Device Tokens, Notification Read & Recipient Resolution RPCs

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §4.1–§4.4
- **Dependencies:** Phase 8 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase09_device_tokens_and_recipient_resolution.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase09_device_tokens_and_recipient_resolution`.
  2. Implement `public.register_device_token(p_fcm_token, p_platform, p_device_id)` with `ON CONFLICT (fcm_token) DO UPDATE` device reassignment.
  3. Implement `public.deactivate_device_token(p_fcm_token)` and `public.mark_notifications_read(p_notification_ids)`.
  4. Implement `public.resolve_blood_request_alert_recipients(p_request_id, p_include_general_app_users, p_limit)` (`service_role` only) strictly honoring `account_status = 'active'`, `blood_alert_opt_in = true`, matching `blood_group`, `is_available = true`, 90-day donation cooldown, excluding the requester, and optionally including opted-in app users with active device tokens who have no conflicting donor profile.
- **Verification Commands:** `pnpm supabase:reset`

### Task 9.2 — Migration 2: Audited Admin Blood & Contact Enquiry RPCs

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §4.5–§4.8
- **Dependencies:** Task 9.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase09_admin_blood_and_enquiry_rpcs.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase09_admin_blood_and_enquiry_rpcs`.
  2. Implement `public.admin_search_blood_donors(...)`, `public.admin_update_blood_donor(...)`, `public.admin_update_blood_request(...)`, and `public.admin_update_contact_enquiry(...)` enforcing active admin authorization, terminal-state guards, idempotency, and immutable `audit_logs`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 9.3 — Update `@workspace/shared` Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §6
- **Dependencies:** Task 9.2
- **Expected Files Affected:**
  - `packages/shared/src/schemas/blood-notifications.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 9.4 — Implement Shared FCM, SMS & Notification Helpers

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §5.1
- **Dependencies:** Task 9.1
- **Expected Files Affected:**
  - `supabase/functions/_shared/env.ts` (add `isFcmMockModeEnabled()`, `isSmsMockModeEnabled()`)
  - `supabase/functions/_shared/fcm.ts`
  - `supabase/functions/_shared/sms.ts`
  - `supabase/functions/_shared/notifications.ts`
  - `supabase/.env.example` (document `FCM_MOCK_MODE`, `SMS_MOCK_MODE`, `SMS_PROVIDER`, SMS credentials)
- **Verification Commands:** `deno check --config supabase/functions/deno.json supabase/functions/_shared/*.ts`

### Task 9.5 — Implement Five Phase 9 Edge Functions & Update `supabase/config.toml`

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §5.2
- **Dependencies:** Task 9.3, Task 9.4
- **Expected Files Affected:**
  - `supabase/functions/public-blood-donor-register/index.ts`
  - `supabase/functions/public-blood-request/index.ts`
  - `supabase/functions/admin-broadcast-blood-request/index.ts`
  - `supabase/functions/public-contact-enquiry/index.ts`
  - `supabase/functions/dispatch-notification/index.ts`
  - `supabase/config.toml` (add `verify_jwt = false` entries for all 5 functions)
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json \
    supabase/functions/public-blood-donor-register/index.ts \
    supabase/functions/public-blood-request/index.ts \
    supabase/functions/admin-broadcast-blood-request/index.ts \
    supabase/functions/public-contact-enquiry/index.ts \
    supabase/functions/dispatch-notification/index.ts
  ```

### Task 9.6 — Wire Non-Blocking Push Notifications into Existing Phase 6–8 Edge Functions

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §3.1 (Item 4), §2 (Item 3)
- **Dependencies:** Task 9.4
- **Expected Files Affected:**
  - `supabase/functions/create-booking/index.ts`
  - `supabase/functions/respond-booking-offer/index.ts`
  - `supabase/functions/cancel-booking/index.ts`
  - `supabase/functions/admin-assign-rider/index.ts`
  - `supabase/functions/update-ride-status/index.ts`
  - `supabase/functions/request-fare-change/index.ts`
  - `supabase/functions/respond-fare-change/index.ts`
- **Implementation Requirements:**
  Invoke `safeSendUserNotification(...)` strictly _after_ each RPC succeeds so notification delivery records persist in `public.notifications` without ever altering HTTP status codes or rolling back core operations.
- **Verification Commands:** `pnpm backend:typecheck`

### Task 9.7 — Write Unit Tests for Phase 9 Schemas, FCM & SMS Runtime

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §7, §8
- **Dependencies:** Task 9.3, Task 9.4
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/blood-notifications-schemas.test.ts`
  - `supabase/tests/unit/fcm_sms_notifications.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 9.8 — Configure Integration Runner & Write End-to-End Phase 9 Integration Tests

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §7, §8
- **Dependencies:** Task 9.5, Task 9.6, Task 9.7
- **Expected Files Affected:**
  - `supabase/scripts/run-integration-tests.*` (pass `FCM_MOCK_MODE=true` and `SMS_MOCK_MODE=true` strictly under `APP_ENV=local`)
  - `supabase/tests/integration/blood_and_notifications.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-09-blood-donation-and-notifications.md` §7 against live local Supabase + served Edge Functions, explicitly proving:
  1. `public-blood-donor-register` (valid `201`, age/date validation `400`, same-phone upsert without duplicate) and `public-contact-enquiry` (`400` without phone/email, valid `201`).
  2. `public-blood-request` auto-broadcast for both `urgency: 'critical'` AND `urgency: 'normal'` with `needed_by` within 24 hours — verifying exact recipient targeting (matching eligible donor + opted-in app user alerted; wrong blood group, 90-day cooldown donor, unavailable donor, opted-out user, suspended user, and requester all EXCLUDED), dual-channel `fcm_status = 'sent'` & `sms_status = 'sent'`, and `broadcast_sent_at` / `notified_users_count`.
  3. Non-emergency blood request (`urgency: 'normal'` > 24h) or `auto_broadcast_blood_requests = false` saves without broadcasting until admin invokes `admin-broadcast-blood-request` (with duplicate `409` guard, `force_rebroadcast` + reason support, non-admin `403`, and `audit_logs`).
  4. Device token lifecycle (`register_device_token`, account switch transfer, `deactivate_device_token`), `mark_notifications_read`, automatic deactivation of `invalid_mock_*` tokens during dispatch, and non-blocking failure resilience (`fail_mock_*` / phone ending `0000`).
  5. `dispatch-notification` denies `anon` & regular users (`401`/`403`) and succeeds with `service_role` Bearer token.
  6. `admin_search_blood_donors`, `admin_update_blood_donor`, `admin_update_blood_request`, and `admin_update_contact_enquiry` (filtering, terminal guards, idempotency, `audit_logs`).
  7. Ride/fare Edge Function notification persistence verified (e.g., `create-booking` / `request-fare-change` inserts a `notifications` row cleanly without breaking Phase 6–8 tests).
- **Verification Commands:** `pnpm backend:test:integration`

### Task 9.9 — Run Full `pnpm backend:verify` Across Phases 1–9

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §8
- **Dependencies:** Tasks 9.1–9.8
- **Verification Commands:** `pnpm backend:verify`
- **Completion Criteria:** Full reset, typegen, typecheck, unit/parity tests, and all Phase 1–9 integration tests exit with code `0`.

### Task 9.10 — Perform Boundary Audit & Deliver Completion Report

- **Spec Reference:** `specs/phase-09-blood-donation-and-notifications.md` §2, §8
- **Dependencies:** Task 9.9
- **Verification Commands:**
  ```bash
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** Boundary check prints `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-09.md` are marked `[x]`, and the filled report below is delivered directly to the user.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 9 Completion Report — Blood Donation, Public Enquiries, Emergency SMS + Push Broadcasts & FCM Notifications

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 10 / 10
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/_shared/fcm.ts`, `sms.ts`, `notifications.ts`, `env.ts`
- `supabase/functions/public-blood-donor-register/index.ts`, `public-blood-request/index.ts`, `admin-broadcast-blood-request/index.ts`, `public-contact-enquiry/index.ts`, `dispatch-notification/index.ts`
- Wired Phase 6–8 Edge Functions
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                       | Command                         | Result    | Summary                                                                                              |
| :-------------------------- | :------------------------------ | :-------- | :--------------------------------------------------------------------------------------------------- |
| Full DB Reset               | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–9 migrations applied cleanly                                                                 |
| DB Type Generation          | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts`                                                                      |
| Shared & Deno Typecheck     | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                                                                                             |
| Unit & Parity Tests         | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                                                                                   |
| Phase 1–9 Integration Tests | `pnpm backend:test:integration` | PASS/FAIL | Emergency blood SMS+push targeting, token lifecycle, failure isolation & ride notifications verified |
| Master Pipeline             | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                                                                                          |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Readiness for Phase 10

- Confirm blood donation, emergency SMS+push alerts, public enquiries, and FCM notifications are verified and ready for the final backend phase — Phase 10 (Admin APIs, Analytics, Pricing/Commission Settings & Production Hardening).
```
