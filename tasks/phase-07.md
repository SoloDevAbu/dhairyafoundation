# Phase 7 Tasks — Live Location Tracking, Ride Lifecycle & Cash-Ride Commission Accrual

> **Historical baseline · Phase 07.** Replace immediate acceptance tracking with scheduled pickup and actual journey access in 18. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/003`, `docs/decisions/006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-07-live-location-and-ride-lifecycle.md`.
2. **Execute Sequentially:** Complete Tasks `7.1` through `7.8` in order. Never edit Phase 1–6 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `7.8` passes, output the filled **Phase 7 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 7.1:** Create Phase 7 Migration 1 — `upsert_rider_location`, `get_active_ride_tracking` & `get_my_ride_history` RPCs
- [x] **Task 7.2:** Create Phase 7 Migration 2 — `transition_ride_status` RPC (Lifecycle Enforcement, Fare Mismatch Flagging & Cash-Ride Commission Posting / Auto-Blocking)
- [x] **Task 7.3:** Add `@workspace/shared` Ride Schemas (`ride.ts`) + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 7.4:** Implement `update-ride-status` Edge Function + Update `supabase/config.toml`
- [x] **Task 7.5:** Write Unit Tests for `@workspace/shared` Ride Schemas (`ride-schemas.test.ts`)
- [x] **Task 7.6:** Write End-to-End Integration Test Suite (`supabase/tests/integration/live_location_and_ride_lifecycle.test.ts`)
- [x] **Task 7.7:** Verify `pnpm backend:verify` End-to-End Across Phases 1–7
- [x] **Task 7.8:** Perform Backend-Only Boundary Audit & Deliver Phase 7 Completion Report

---

## Detailed Task Breakdown

### Task 7.1 — Migration 1: Live Location Upsert, Active Tracking & Ride History RPCs

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §4.1–§4.3
- **Dependencies:** Phase 6 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase07_live_location_and_tracking.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase07_live_location_and_tracking`.
  2. Implement `public.upsert_rider_location(p_lat, p_lng, p_heading, p_speed_mps, p_accuracy_meters)` enforcing approved active rider, coordinate/kinematic bounds, single-row `UPSERT` on `rider_locations`, and adaptive ping interval return (`idle_location_interval_seconds` vs `active_ride_location_interval_seconds`).
  3. Implement `public.get_active_ride_tracking(p_booking_id)` enforcing strict owner/assigned-rider/admin access, returning live `rider_location` ONLY during `accepted` / `arrived_at_pickup` / `in_progress`, and returning safe assigned rider details with zero KYC or commission leakage.
  4. Implement `public.get_my_ride_history(p_mode, p_status, p_page, p_page_size)` supporting paginated `'user'` and `'rider'` history with safe counterparty summaries and zero location leakage.
- **Verification Commands:** `pnpm supabase:reset`

### Task 7.2 — Migration 2: Ride Lifecycle Transitions & Cash-Ride Commission Accrual RPC

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §4.4
- **Dependencies:** Task 7.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase07_ride_lifecycle_and_cash_commission.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase07_ride_lifecycle_and_cash_commission`.
  2. Implement `public.transition_ride_status(p_booking_id, p_next_status, p_rider_reported_fare_paise)` with strict lock order (`bookings` -> `riders` `FOR UPDATE`), assigned-rider authorization, sequential step validation (`accepted -> arrived_at_pickup -> in_progress -> completed`), mandatory `rider_reported_fare_paise` on cash completion, immediate mismatch flagging against `agreed_fare_paise`, immutable `booking_events`, and atomic cash-ride commission posting (`rider_commission_ledger`, `unpaid_cash_rides_count += 1`, `commission_due_paise += commission`, auto `is_dues_blocked = true` & `is_online = false` when `unpaid_cash_rides_count >= max_unpaid_cash_rides AND commission_due_paise > 0`).
  3. Ensure `online` ride completion does NOT increment `unpaid_cash_rides_count` or `commission_due_paise`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 7.3 — Update `@workspace/shared` Ride Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §6
- **Dependencies:** Task 7.2
- **Expected Files Affected:**
  - `packages/shared/src/schemas/ride.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 7.4 — Implement `update-ride-status` Edge Function & Update `supabase/config.toml`

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §5
- **Dependencies:** Task 7.3
- **Expected Files Affected:**
  - `supabase/functions/update-ride-status/index.ts`
  - `supabase/config.toml` (add `[functions.update-ride-status] verify_jwt = false`)
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json supabase/functions/update-ride-status/index.ts
  ```

### Task 7.5 — Write `@workspace/shared` Ride Schema Unit Tests

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §6, §7
- **Dependencies:** Task 7.3
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/ride-schemas.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 7.6 — Write End-to-End Integration Test Suite

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §7, §8
- **Dependencies:** Task 7.4, Task 7.5
- **Expected Files Affected:**
  - `supabase/tests/integration/live_location_and_ride_lifecycle.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-07-live-location-and-ride-lifecycle.md` §7 against live local Supabase + served Edge Functions, explicitly testing:
  1. Single-row `upsert_rider_location` (`COUNT(*) = 1` across repeated pings, PostGIS sync, adaptive idle vs active-ride interval, rejection for non-approved rider & invalid coordinates).
  2. `get_active_ride_tracking` & direct PostgREST `rider_locations` privacy across the full ride lifecycle (`offering` -> `accepted` -> `arrived_at_pickup` -> `in_progress` -> `completed`), proving `userB` is always denied and `userA` loses location visibility immediately on completion.
  3. `POST /functions/v1/update-ride-status`: `401` unauthenticated, `403` wrong rider/passenger, `409` invalid transition skips, `400` missing cash fare, and valid full progression with timestamps + `booking_events`.
  4. **Full Cash-Ride Commission Cap -> Block -> Razorpay Settlement -> Unblock loop**: 5th cash ride triggers `is_dues_blocked = true`, `is_online = false`, `cash_ride_commission` ledger row, and `COMMISSION_DUES_LIMIT_REACHED` on `set_rider_online_status(true)`; settling via `create-commission-settlement-order` + signed `razorpay-webhook` clears the block and restores online eligibility.
  5. Online ride completion leaves `unpaid_cash_rides_count` and `commission_due_paise` untouched.
  6. Cash ride completion where `rider_reported_fare_paise !== agreed_fare_paise` immediately flags `fare_mismatch = true` and `fare_dispute_status = 'flagged'`.
  7. `get_my_ride_history` pagination, status filtering, and `'user'` / `'rider'` isolation.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 7.7 — Run Full `pnpm backend:verify` Across Phases 1–7

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §8
- **Dependencies:** Tasks 7.1–7.6
- **Verification Commands:** `pnpm backend:verify`
- **Completion Criteria:** Full reset, typegen, typecheck, unit/parity tests, and all Phase 1–7 integration tests exit with code `0`.

### Task 7.8 — Perform Boundary Audit & Deliver Completion Report

- **Spec Reference:** `specs/phase-07-live-location-and-ride-lifecycle.md` §2, §8
- **Dependencies:** Task 7.7
- **Verification Commands:**
  ```bash
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** Boundary check prints `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-07.md` are marked `[x]`, and the filled report below is delivered directly to the user.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 7 Completion Report — Live Location Tracking, Ride Lifecycle & Cash-Ride Commission Accrual

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 8 / 8
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/update-ride-status/index.ts`
- `supabase/config.toml`
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                       | Command                         | Result    | Summary                                                                               |
| :-------------------------- | :------------------------------ | :-------- | :------------------------------------------------------------------------------------ |
| Full DB Reset               | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–7 migrations applied cleanly                                                  |
| DB Type Generation          | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts`                                                       |
| Shared & Deno Typecheck     | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                                                                              |
| Unit & Parity Tests         | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                                                                    |
| Phase 1–7 Integration Tests | `pnpm backend:test:integration` | PASS/FAIL | Live location privacy, ride transitions, cash commission cap block & unblock verified |
| Master Pipeline             | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                                                                           |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Readiness for Phase 8

- Confirm live location tracking, ride status transitions, cash-ride commission posting/auto-blocking, and ride history are verified and ready for Phase 8 (Fare Change Approvals, User Fare Confirmation, Feedback & Complaints).
```
