# Phase 4 Tasks — Rider Management, Applications, Documents & Eligibility

> **Historical baseline · Phase 04.** Extend onboarding, primary vehicles and calendar eligibility in 12–14. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-04-rider-management.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/001–006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-04-rider-management.md`.
2. **Prerequisite:** Confirm Phase 3b (`tasks/phase-03b.md`) is 100% complete before starting Task `4.1`.
3. **Execute Sequentially:** Complete Tasks `4.1` through `4.9` in order. Never edit Phase 1–3b migration files.
4. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
5. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
6. **Final Audit & Direct Report:** After Task `4.9` passes, output the filled **Phase 4 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 4.1:** Create Phase 4 Migration 1 — Rate-Limit RPC & Rider Self-Service RPCs (`submit_rider_application`, `register_rider_document`, `update_my_rider_profile`)
- [x] **Task 4.2:** Create Phase 4 Migration 2 — Rider Eligibility & Online/Offline RPCs (`is_rider_dispatch_eligible`, `get_rider_eligibility_status`, `set_rider_online_status` with Cash-Ride Dues Cap)
- [x] **Task 4.3:** Create Phase 4 Migration 3 — Audited Admin Rider RPCs (`admin_review_rider_application`, `admin_verify_rider_document`, `admin_set_rider_status`)
- [x] **Task 4.4:** Add `@workspace/shared` Rider Constants & Zod Schemas + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 4.5:** Implement Reusable Edge Function Utilities (`_shared/turnstile.ts` & `_shared/rate-limit.ts`)
- [x] **Task 4.6:** Implement Edge Functions (`public-rider-application` & `rider-apply`) + Update `supabase/config.toml`
- [x] **Task 4.7:** Write Unit Tests for `@workspace/shared` Rider Schemas & Deno `_shared/turnstile.ts` + `_shared/rate-limit.ts`
- [x] **Task 4.8:** Write End-to-End Integration Tests (`supabase/tests/integration/rider_management.test.ts`)
- [x] **Task 4.9:** Run Full `pnpm backend:verify`, Boundary Audit & Deliver Phase 4 Completion Report

---

## Detailed Task Breakdown

### Task 4.1 — Migration 1: Rate-Limit RPC & Rider Application/Document/Profile RPCs

- **Spec Reference:** `specs/phase-04-rider-management.md` §4.1–§4.4
- **Dependencies:** Phase 3b complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase04_rider_self_service_rpcs.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase04_rider_self_service_rpcs`.
  2. Implement `check_and_increment_rate_limit` (`service_role` only), `submit_rider_application`, `register_rider_document`, and `update_my_rider_profile` per §4.1–§4.4.
- **Verification Commands:** `pnpm supabase:reset`

### Task 4.2 — Migration 2: Rider Eligibility & Online/Offline RPCs (Cash-Ride Dues Cap)

- **Spec Reference:** `specs/phase-04-rider-management.md` §4.5, §4.6
- **Dependencies:** Task 4.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase04_rider_eligibility_and_online.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase04_rider_eligibility_and_online`.
  2. Implement `is_rider_dispatch_eligible(p_rider_id)` checking all 6 conditions including `within_cash_dues_limit` (`is_dues_blocked = false AND unpaid_cash_rides_count < settings.max_unpaid_cash_rides`).
  3. Implement `get_rider_eligibility_status(p_rider_id DEFAULT NULL)` returning `checks`, `dues_summary`, and `blocking_reasons`.
  4. Implement `set_rider_online_status(p_is_online)` enforcing ordered error codes: `ACCOUNT_SUSPENDED`, `RIDER_NOT_APPROVED`, `COMMISSION_DUES_LIMIT_REACHED`, `RIDER_LOCATION_STALE`, `OUT_OF_SERVICE_AREA`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 4.3 — Migration 3: Audited Admin Rider Management RPCs

- **Spec Reference:** `specs/phase-04-rider-management.md` §4.7–§4.9
- **Dependencies:** Task 4.2
- **Expected Files Affected:** `supabase/migrations/<ts3>_phase04_admin_rider_rpcs.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase04_admin_rider_rpcs`.
  2. Implement `admin_review_rider_application`, `admin_verify_rider_document`, and `admin_set_rider_status` with strict admin authorization, idempotency where specified, `is_online = false` on suspension, and immutable `audit_logs`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 4.4 — Update `@workspace/shared` Rider Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-04-rider-management.md` §6
- **Dependencies:** Task 4.3
- **Expected Files Affected:**
  - `packages/shared/src/constants/domain.ts`
  - `packages/shared/src/schemas/rider.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts`
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 4.5 — Implement Reusable Edge Function Utilities (`turnstile.ts` & `rate-limit.ts`)

- **Spec Reference:** `specs/phase-04-rider-management.md` §5.1
- **Dependencies:** Task 4.1
- **Expected Files Affected:**
  - `supabase/functions/_shared/turnstile.ts`
  - `supabase/functions/_shared/rate-limit.ts`
- **Verification Commands:** `deno check --config supabase/functions/deno.json supabase/functions/_shared/*.ts`

### Task 4.6 — Implement Edge Functions (`public-rider-application` & `rider-apply`)

- **Spec Reference:** `specs/phase-04-rider-management.md` §5.2, §5.3
- **Dependencies:** Task 4.4, Task 4.5
- **Expected Files Affected:**
  - `supabase/functions/public-rider-application/index.ts`
  - `supabase/functions/rider-apply/index.ts`
  - `supabase/config.toml`
- **Verification Commands:** `deno check --config supabase/functions/deno.json supabase/functions/public-rider-application/index.ts supabase/functions/rider-apply/index.ts`

### Task 4.7 — Implement Unit Tests for Rider Schemas, Turnstile & Rate Limiter

- **Spec Reference:** `specs/phase-04-rider-management.md` §7, §8
- **Dependencies:** Task 4.4, Task 4.5
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/rider-schemas.test.ts`
  - `supabase/tests/unit/turnstile_rate_limit.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 4.8 — Implement End-to-End Phase 4 Integration Test Suite

- **Spec Reference:** `specs/phase-04-rider-management.md` §7, §8
- **Dependencies:** Task 4.6, Task 4.7
- **Expected Files Affected:**
  - `supabase/tests/integration/rider_management.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-04-rider-management.md` §7 against live local Supabase + served Edge Functions, explicitly testing:
  - Public application `201`, duplicate pending phone `409`, rate-limit `429`.
  - In-app `rider-apply` `401` unauthenticated, `201` authenticated, `409` duplicate pending, re-apply after rejection.
  - `register_rider_document` valid path vs wrong UID/`..` traversal (`FORBIDDEN`) vs bad MIME/size (`VALIDATION_ERROR`).
  - `admin_review_rider_application` (public link enforcement, approval, rejection with reason, audit log), `admin_verify_rider_document`, `admin_set_rider_status` (suspension forces `is_online = false`).
  - `set_rider_online_status` & `get_rider_eligibility_status` ordered gates: `RIDER_NOT_APPROVED` -> `COMMISSION_DUES_LIMIT_REACHED` (tested for BOTH `is_dues_blocked = true` AND `unpaid_cash_rides_count >= max_unpaid_cash_rides`) -> `RIDER_LOCATION_STALE` -> `OUT_OF_SERVICE_AREA` -> success when approved, under dues cap (e.g., 4 of 5 unpaid cash rides), and fresh in-area GPS.
  - `check_and_increment_rate_limit` denied for `anon` and `authenticated`.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 4.9 — Run Full `pnpm backend:verify`, Boundary Audit & Final Report

- **Spec Reference:** `specs/phase-04-rider-management.md` §8
- **Dependencies:** Tasks 4.1–4.8
- **Verification Commands:**
  ```bash
  pnpm backend:verify
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** `pnpm backend:verify` exits `0`, boundary check prints `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-03b.md` and `tasks/phase-04.md` are marked `[x]`, and the final completion report is delivered.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 3b + Phase 4 Completion Report — Commission/Pricing Alignment & Rider Management

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Phase 3b Tasks Completed:** 4 / 4
- **Phase 4 Tasks Completed:** 9 / 9
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/seed.sql`
- `supabase/functions/_shared/...`
- `supabase/functions/public-rider-application/index.ts`, `rider-apply/index.ts`
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                              | Command                         | Result    | Summary                                             |
| :--------------------------------- | :------------------------------ | :-------- | :-------------------------------------------------- |
| Full DB Reset + 100% RLS Assertion | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–4 migrations & updated seed applied cleanly |
| DB Type Generation                 | `pnpm db:types`                 | PASS/FAIL | `database.types.ts` regenerated cleanly             |
| Shared & Deno Typecheck            | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                                            |
| Unit & Error-Code Parity Tests     | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                                  |
| Phase 1–4 Integration Tests        | `pnpm backend:test:integration` | PASS/FAIL | X passed, 0 failed                                  |
| Master Pipeline                    | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                                         |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Readiness for Phase 5

- Confirm schema, commission dues blocking, per-km pricing settings, Turnstile, rate limiting, and rider management are verified and ready for Phase 5 (Razorpay Online Ride Payments, Rider Commission Settlements & Public 80G Donations).
```
