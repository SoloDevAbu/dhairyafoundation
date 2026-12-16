# Phase 6 Tasks — Per-KM Fare Estimation, Ambulance Booking & Atomic Dispatch

> **Historical baseline · Phase 06.** Supersede automatic assignment and waves with city invitations, comparison and selection in 15–17. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/003`, `docs/decisions/006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-06-ambulance-booking-and-dispatch.md`.
2. **Execute Sequentially:** Complete Tasks `6.1` through `6.9` in order. Never edit Phase 1–5 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `6.9` passes, output the filled **Phase 6 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 6.1:** Create Phase 6 Migration 1 — Service-Area Helper, `estimate_ambulance_fare`, `dispatch_next_booking_wave` & `create_booking_and_dispatch_wave`
- [x] **Task 6.2:** Create Phase 6 Migration 2 — Atomic `accept_booking_offer`, `reject_booking_offer`, `process_expired_booking_offers` & `pg_cron` Schedule
- [x] **Task 6.3:** Create Phase 6 Migration 3 — Role-Enforced `cancel_booking` & Audited `admin_assign_or_reassign_rider`
- [x] **Task 6.4:** Add `@workspace/shared` Booking & Dispatch Zod Schemas + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 6.5:** Implement Dispatch Edge Functions (`create-booking`, `respond-booking-offer`, `cancel-booking`, `admin-assign-rider`) + Update `supabase/config.toml`
- [x] **Task 6.6:** Write Unit Tests for `@workspace/shared` Booking Schemas (`booking-schemas.test.ts`)
- [x] **Task 6.7:** Write End-to-End & Concurrency Integration Test Suite (`supabase/tests/integration/booking_and_dispatch.test.ts`)
- [x] **Task 6.8:** Verify `pnpm backend:verify` End-to-End Across Phases 1–6
- [x] **Task 6.9:** Perform Backend-Only Boundary Audit & Deliver Phase 6 Completion Report

---

## Detailed Task Breakdown

### Task 6.1 — Migration 1: Fare Estimation & Booking Creation / Wave Dispatch RPCs

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §4.1–§4.4
- **Dependencies:** Phase 5 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase06_fare_estimate_and_booking_dispatch.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase06_fare_estimate_and_booking_dispatch`.
  2. Implement `public.is_point_in_service_area(p_lat, p_lng)`.
  3. Implement `public.estimate_ambulance_fare(p_pickup_lat, p_pickup_lng, p_destination_lat, p_destination_lng)` using PostGIS `ST_Distance` × `road_distance_multiplier` and `service_settings` (`per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`).
  4. Implement `public.dispatch_next_booking_wave(p_booking_id)` (`service_role` only) reusing `public.is_rider_dispatch_eligible(r.id)`, expanding radius across waves `1..max_offer_waves`, skipping previously offered riders, and falling back to `no_rider_available`.
  5. Implement `public.create_booking_and_dispatch_wave(...)` validating active user, service bounds, one-active-booking constraint (`ACTIVE_BOOKING_EXISTS`), snapshotting per-km & commission rates, generating unique `booking_code`, inserting `bookings` + `booking_events`, and dispatching Wave 1 atomically.
- **Verification Commands:** `pnpm supabase:reset`

### Task 6.2 — Migration 2: Atomic Offer Acceptance, Rejection, Expiration & `pg_cron`

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §4.5–§4.7
- **Dependencies:** Task 6.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase06_atomic_offer_acceptance_and_expiry.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase06_atomic_offer_acceptance_and_expiry`.
  2. Implement `public.accept_booking_offer(p_offer_id)` with strict deterministic lock ordering (`bookings` -> `riders` -> `booking_offers` `FOR UPDATE`), full in-transaction re-verification (approval, dues cap, single active ride, fresh GPS, offer expiry, unassigned booking), superseding sibling offers, and logging `booking_events`.
  3. Implement `public.reject_booking_offer(p_offer_id, p_reason)` with automatic `dispatch_next_booking_wave` escalation when all active wave offers are rejected.
  4. Implement `public.process_expired_booking_offers()` (`service_role` only) and defensive `pg_cron` job registration (`dhairya-expire-booking-offers`).
- **Verification Commands:** `pnpm supabase:reset`

### Task 6.3 — Migration 3: Cancellation & Admin Manual Dispatch / Reassignment RPCs

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §4.8, §4.9
- **Dependencies:** Task 6.2
- **Expected Files Affected:** `supabase/migrations/<ts3>_phase06_cancellation_and_admin_dispatch.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase06_cancellation_and_admin_dispatch`.
  2. Implement `public.cancel_booking(p_booking_id, p_reason)` enforcing distinct user/rider/admin permissions, mandatory reasons for rider/admin, superseding pending offers, and logging `booking_events` + `audit_logs` (for admin).
  3. Implement `public.admin_assign_or_reassign_rider(p_booking_id, p_rider_id, p_reason)` validating active admin, assignable status, approved/active/non-busy rider, clearing `arrived_at` on reassignment from `arrived_at_pickup`, superseding pending offers, and writing `booking_events` + `audit_logs`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 6.4 — Update `@workspace/shared` Booking Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §6
- **Dependencies:** Task 6.3
- **Expected Files Affected:**
  - `packages/shared/src/schemas/booking.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 6.5 — Implement Phase 6 Edge Functions & Update `supabase/config.toml`

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §5
- **Dependencies:** Task 6.4
- **Expected Files Affected:**
  - `supabase/functions/create-booking/index.ts`
  - `supabase/functions/respond-booking-offer/index.ts`
  - `supabase/functions/cancel-booking/index.ts`
  - `supabase/functions/admin-assign-rider/index.ts`
  - `supabase/config.toml` (add `verify_jwt = false` entries for all 4 functions)
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json \
    supabase/functions/create-booking/index.ts \
    supabase/functions/respond-booking-offer/index.ts \
    supabase/functions/cancel-booking/index.ts \
    supabase/functions/admin-assign-rider/index.ts
  ```

### Task 6.6 — Write `@workspace/shared` Booking Schema Unit Tests

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §6, §7
- **Dependencies:** Task 6.4
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/booking-schemas.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 6.7 — Write End-to-End & Concurrency Integration Tests

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §7, §8
- **Dependencies:** Task 6.5, Task 6.6
- **Expected Files Affected:**
  - `supabase/tests/integration/booking_and_dispatch.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-06-ambulance-booking-and-dispatch.md` §7 against live local Supabase + served Edge Functions, explicitly testing:
  1. Per-km fare estimation (`estimate_ambulance_fare`), `OUT_OF_SERVICE_AREA` rejection, and dynamic admin `per_km_rate_paise` update changing new estimates without mutating existing booking snapshots.
  2. `create-booking` with `Idempotency-Key` (exact replay + `409 IDEMPOTENCY_CONFLICT` on changed payload) and `409 ACTIVE_BOOKING_EXISTS` on second booking.
  3. PostGIS nearest-rider matching excluding dues-blocked (`is_dues_blocked = true` / `unpaid_cash_rides_count >= max_unpaid_cash_rides`) and stale-GPS riders.
  4. **True concurrent offer acceptance (`Promise.all`)**: two offered riders accept simultaneously -> strictly 1 wins (`200`), loser receives `409 BOOKING_ALREADY_ASSIGNED`, losing offer is `superseded`.
  5. Offer rejection wave escalation (Wave 1 all reject -> Wave 2 expanded radius -> never re-offering Wave 1 riders).
  6. Offer expiration (`expires_at <= now()`): late accept returns `409 OFFER_EXPIRED`; `process_expired_booking_offers()` escalates or transitions to `no_rider_available` with `emergency_phone`.
  7. Cancellations by user, rider (requiring reason), and admin (including `in_progress` cancellation + `audit_logs`), blocking user/rider cancel on `in_progress`.
  8. Admin manual dispatch (`no_rider_available` -> `accepted`) and reassignment (`arrived_at_pickup` -> `accepted` with new rider, clearing `arrived_at`, rejecting `RIDER_ALREADY_BUSY`, denying non-admin `403`, recording `booking_events` + `audit_logs`).
  9. Internal RPCs (`process_expired_booking_offers`, `dispatch_next_booking_wave`) denied to `anon` and `authenticated`.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 6.8 — Run Full `pnpm backend:verify` Across Phases 1–6

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §8
- **Dependencies:** Tasks 6.1–6.7
- **Verification Commands:** `pnpm backend:verify`
- **Completion Criteria:** Full reset, typegen, typecheck, unit/parity tests, and all Phase 1–6 integration tests exit with code `0`.

### Task 6.9 — Perform Boundary Audit & Deliver Completion Report

- **Spec Reference:** `specs/phase-06-ambulance-booking-and-dispatch.md` §2, §8
- **Dependencies:** Task 6.8
- **Verification Commands:**
  ```bash
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** Boundary check prints `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-06.md` are marked `[x]`, and the filled report below is delivered directly to the user.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 6 Completion Report — Per-KM Fare Estimation, Ambulance Booking & Atomic Dispatch

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 9 / 9
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/create-booking/index.ts`
- `supabase/functions/respond-booking-offer/index.ts`
- `supabase/functions/cancel-booking/index.ts`
- `supabase/functions/admin-assign-rider/index.ts`
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                                     | Command                         | Result    | Summary                                                                             |
| :---------------------------------------- | :------------------------------ | :-------- | :---------------------------------------------------------------------------------- |
| Full DB Reset                             | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–6 migrations applied cleanly                                                |
| DB Type Generation                        | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts`                                                     |
| Shared & Deno Typecheck                   | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                                                                            |
| Unit & Parity Tests                       | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                                                                  |
| Phase 1–6 Integration & Concurrency Tests | `pnpm backend:test:integration` | PASS/FAIL | Concurrent `Promise.all` accept, escalation, expiry, cancel & admin dispatch passed |
| Master Pipeline                           | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                                                                         |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details (e.g., `pg_cron` interval syntax supported in local Supabase).

## 5. Readiness for Phase 7

- Confirm per-km fare estimation, PostGIS dispatch, atomic offer acceptance, wave escalation, cancellations, and manual admin dispatch are verified and ready for Phase 7 (Live Rider Location Tracking, Ride Lifecycle Transitions & Cash-Ride Commission Accrual).
```
