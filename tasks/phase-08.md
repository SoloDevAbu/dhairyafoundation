# Phase 8 Tasks — Fare Accountability, Feedback & Complaints

> **Historical baseline · Phase 08.** Retain explicit fare approval, complaints, ratings and disputes in 16 and 18–19. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-08-fare-accountability-feedback-and-complaints.md`.
2. **Execute Sequentially:** Complete Tasks `8.1` through `8.8` in order. Never edit Phase 1–7 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `8.8` passes, output the filled **Phase 8 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 8.1:** Create Phase 8 Migration 1 — Pending Fare-Change Terminal Expiry Trigger & Fare Accountability RPCs (`request_fare_change`, `respond_fare_change`, `submit_user_fare_confirmation`)
- [x] **Task 8.2:** Create Phase 8 Migration 2 — Feedback, Complaints & Audited Admin Resolution RPCs (`submit_ride_feedback`, `submit_complaint`, `admin_resolve_fare_dispute`, `admin_update_complaint`)
- [x] **Task 8.3:** Add `@workspace/shared` Fare, Feedback & Complaint Schemas (`fare-feedback.ts`) + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 8.4:** Implement Edge Functions (`request-fare-change`, `respond-fare-change`) + Update `supabase/config.toml`
- [x] **Task 8.5:** Write Unit Tests for `@workspace/shared` Phase 8 Schemas (`fare-feedback-schemas.test.ts`)
- [x] **Task 8.6:** Write End-to-End Integration Test Suite (`supabase/tests/integration/fare_feedback_and_complaints.test.ts`)
- [x] **Task 8.7:** Verify `pnpm backend:verify` End-to-End Across Phases 1–8
- [x] **Task 8.8:** Perform Backend-Only Boundary Audit & Deliver Phase 8 Completion Report

---

## Detailed Task Breakdown

### Task 8.1 — Migration 1: Fare Change Trigger & Fare Accountability RPCs

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §4.1–§4.4
- **Dependencies:** Phase 7 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase08_fare_accountability_rpcs.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase08_fare_accountability_rpcs`.
  2. Implement `expire_pending_fare_change_on_terminal_booking()` trigger on `public.bookings`.
  3. Implement `public.request_fare_change(p_booking_id, p_proposed_fare_paise, p_reason)` enforcing assigned active rider, active ride status, blocking post-capture online bookings, rejecting equal fare, blocking duplicate pending requests, and logging `booking_events`.
  4. Implement `public.respond_fare_change(p_request_id, p_decision)` with deterministic lock order (`bookings` -> `fare_change_requests` `FOR UPDATE`), booking-owner authorization, atomic `agreed_fare_paise` + `commission_amount_paise` recalculation on approval, and `booking_events` logging.
  5. Implement `public.submit_user_fare_confirmation(p_booking_id, p_confirmed_fare_paise)` enforcing completed booking ownership, idempotent exact replay, mismatch conflict on differing re-submission, automatic `fare_mismatch = true` & `fare_dispute_status = 'flagged'` detection, and `booking_events`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 8.2 — Migration 2: Feedback, Complaints & Audited Admin Resolution RPCs

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §4.5–§4.8
- **Dependencies:** Task 8.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase08_feedback_complaints_and_admin_disputes.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase08_feedback_complaints_and_admin_disputes`.
  2. Implement `public.submit_ride_feedback(p_booking_id, p_rating, p_comment)` deriving `user_id` & `rider_id` server-side and enforcing one rating per completed booking.
  3. Implement `public.submit_complaint(p_booking_id, p_category, p_description)` supporting general and booking-linked complaints with server-side ownership validation and `against_rider_id` resolution.
  4. Implement `public.admin_resolve_fare_dispute(p_booking_id, p_status, p_notes)` enforcing active admin role, flagged discrepancy requirement, non-reopening of `resolved`, idempotency, `booking_events`, and immutable `audit_logs`.
  5. Implement `public.admin_update_complaint(p_complaint_id, p_status, p_resolution_notes)` enforcing active admin role, mandatory notes on `resolved`/`dismissed`, non-reopening of closed complaints, idempotency, and immutable `audit_logs`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 8.3 — Update `@workspace/shared` Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §6
- **Dependencies:** Task 8.2
- **Expected Files Affected:**
  - `packages/shared/src/schemas/fare-feedback.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 8.4 — Implement Phase 8 Edge Functions & Update `supabase/config.toml`

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §5
- **Dependencies:** Task 8.3
- **Expected Files Affected:**
  - `supabase/functions/request-fare-change/index.ts`
  - `supabase/functions/respond-fare-change/index.ts`
  - `supabase/config.toml` (add `verify_jwt = false` entries for both functions)
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json \
    supabase/functions/request-fare-change/index.ts \
    supabase/functions/respond-fare-change/index.ts
  ```

### Task 8.5 — Write `@workspace/shared` Phase 8 Schema Unit Tests

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §6, §7
- **Dependencies:** Task 8.3
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/fare-feedback-schemas.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 8.6 — Write End-to-End Integration Test Suite

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §7, §8
- **Dependencies:** Task 8.4, Task 8.5
- **Expected Files Affected:**
  - `supabase/tests/integration/fare_feedback_and_complaints.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-08-fare-accountability-feedback-and-complaints.md` §7 against live local Supabase + served Edge Functions, explicitly testing:
  1. `request-fare-change`: `Idempotency-Key` replay & `409 IDEMPOTENCY_CONFLICT`, `403` wrong rider/passenger, `400` equal fare, `409` duplicate pending request, `409` post-capture online booking block.
  2. `respond-fare-change`: rejection leaves `agreed_fare_paise` unchanged and allows a subsequent request; approval atomically updates `agreed_fare_paise` and recomputes `commission_amount_paise`, flowing directly into cash-ride completion commission accrual (`transition_ride_status`).
  3. Pending fare change auto-expires via trigger when a booking transitions to `completed` or `cancelled_*`, rejecting late `respond-fare-change` with `409 INVALID_STATE_TRANSITION`.
  4. `submit_user_fare_confirmation`: matching confirmation keeps `fare_mismatch = false`, exact replay is idempotent, differing re-submission fails `409 CONFLICT`, mismatched confirmation flags `fare_mismatch = true` & `fare_dispute_status = 'flagged'`.
  5. `submit_ride_feedback`: valid rating on completed ride, duplicate blocked `409`, non-completed blocked `409`, unrelated user blocked `403`.
  6. `submit_complaint`: general complaint (null booking), booking-linked complaint auto-populating `against_rider_id`, unrelated booking blocked `403`.
  7. `admin_resolve_fare_dispute` & `admin_update_complaint`: non-admin blocked `403`, `under_review`/`in_review` -> `resolved`/`dismissed` lifecycle, mandatory close notes, idempotency, non-reopening of closed records, and immutable `audit_logs` verification.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 8.7 — Run Full `pnpm backend:verify` Across Phases 1–8

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §8
- **Dependencies:** Tasks 8.1–8.6
- **Verification Commands:** `pnpm backend:verify`
- **Completion Criteria:** Full reset, typegen, typecheck, unit/parity tests, and all Phase 1–8 integration tests exit with code `0`.

### Task 8.8 — Perform Boundary Audit & Deliver Completion Report

- **Spec Reference:** `specs/phase-08-fare-accountability-feedback-and-complaints.md` §2, §8
- **Dependencies:** Task 8.7
- **Verification Commands:**
  ```bash
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** Boundary check prints `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-08.md` are marked `[x]`, and the filled report below is delivered directly to the user.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 8 Completion Report — Fare Accountability, Feedback & Complaints

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 8 / 8
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/request-fare-change/index.ts`
- `supabase/functions/respond-fare-change/index.ts`
- `supabase/config.toml`
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                       | Command                         | Result    | Summary                                                                                                |
| :-------------------------- | :------------------------------ | :-------- | :----------------------------------------------------------------------------------------------------- |
| Full DB Reset               | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–8 migrations applied cleanly                                                                   |
| DB Type Generation          | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts`                                                                        |
| Shared & Deno Typecheck     | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                                                                                               |
| Unit & Parity Tests         | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                                                                                     |
| Phase 1–8 Integration Tests | `pnpm backend:test:integration` | PASS/FAIL | Fare change, terminal auto-expiry, mismatch flagging, feedback, complaints & admin resolution verified |
| Master Pipeline             | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                                                                                            |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Readiness for Phase 9

- Confirm fare accountability, mismatch detection, feedback, and complaints are verified and ready for Phase 9 (Blood Donation, Emergency SMS + Push Broadcasts & FCM Notifications).
```
