# Phase 10 Tasks — Admin APIs, Analytics, Service Settings & Production Hardening

> **Historical baseline · Phase 10.** Extend admin tools and rehearse migration in 19, 21 and 22. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-10-admin-analytics-and-hardening.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/environments.md`, `docs/decisions/001–006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-10-admin-analytics-and-hardening.md`.
2. **Execute Sequentially:** Complete Tasks `10.1` through `10.10` in order. Never edit Phase 1–9 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `10.10` passes, output the filled **Phase 10 & Full Backend Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 10.1:** Create Phase 10 Migration 1 — `admin_get_dashboard_stats` & `admin_update_service_settings` RPCs
- [x] **Task 10.2:** Create Phase 10 Migration 2 — Allowlisted Paginated Admin Query RPCs (`admin_list_riders`, `admin_list_bookings`, `admin_list_financial_records`, `admin_list_operations_queue`)
- [x] **Task 10.3:** Create Phase 10 Migration 3 — Operational Indexes, `cleanup_expired_backend_state` (+ `pg_cron`), `backend_security_audit_snapshot` & 100% RLS Assertion
- [x] **Task 10.4:** Add `@workspace/shared` Admin Schemas (`admin.ts`) + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 10.5:** Add Per-User PostgreSQL Rate-Limiting Hardening to Authenticated Mutation Edge Functions
- [x] **Task 10.6:** Author Production Readiness, Monitoring & Backup/Recovery Runbook (`docs/production-readiness.md`)
- [x] **Task 10.7:** Write Unit Tests for `@workspace/shared` Admin Schemas (`admin-schemas.test.ts`)
- [x] **Task 10.8:** Write Comprehensive Admin, Security Regression & Concurrency Integration Test Suite (`supabase/tests/integration/admin_and_hardening.test.ts`)
- [x] **Task 10.9:** Run Full `pnpm backend:verify` Across All 10 Phases & Verify Zero Regressions
- [x] **Task 10.10:** Perform Final Backend-Only Boundary Audit & Deliver Full Backend Completion Report

---

## Detailed Task Breakdown

### Task 10.1 — Migration 1: Operational Analytics & Audited Service Settings RPCs

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §4.1, §4.2
- **Dependencies:** Phase 9 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase10_admin_analytics_and_settings.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase10_admin_analytics_and_settings`.
  2. Implement `public.admin_get_dashboard_stats(p_from_date, p_to_date)` returning complete booking/daily-series, rider, finance (online rides, cash commissions, settlements, 80G & non-80G donations), blood, and support/rating metrics.
  3. Implement `public.admin_update_service_settings(p_payload)` enforcing strict key allowlist, bounds & cross-field invariants, live `riders.is_dues_blocked` synchronization when `max_unpaid_cash_rides` changes, idempotency, and immutable `audit_logs`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 10.2 — Migration 2: Standardized Paginated Admin Query RPCs

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §4.3
- **Dependencies:** Task 10.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase10_admin_paginated_queries.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase10_admin_paginated_queries`.
  2. Implement `admin_list_riders`, `admin_list_bookings`, `admin_list_financial_records`, and `admin_list_operations_queue` with active-admin authorization, strict allowlist sorting (no dynamic SQL concatenation), accurate `pagination` metadata, and safe joined summaries.
- **Verification Commands:** `pnpm supabase:reset`

### Task 10.3 — Migration 3: Operational Indexes, Housekeeping & Security Audit RPCs

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §4.4
- **Dependencies:** Task 10.2
- **Expected Files Affected:** `supabase/migrations/<ts3>_phase10_hardening_indexes_and_housekeeping.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase10_hardening_indexes_and_housekeeping`.
  2. Add operational B-tree/composite indexes for `audit_logs`, `donations`, `ride_payments`, `rider_commission_settlements`, `complaints`, `blood_requests`, `riders`, and `idempotency_keys(expires_at)`.
  3. Implement `public.cleanup_expired_backend_state()` (`service_role` only) + defensive `pg_cron` schedule (`dhairya-cleanup-expired-state`).
  4. Implement `public.backend_security_audit_snapshot()` (`service_role` only).
  5. End migration with a `DO $$` assertion confirming zero tables in `public` have `relrowsecurity = false`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 10.4 — Update `@workspace/shared` Admin Schemas & Regenerate Database Types

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §6 (Item 1)
- **Dependencies:** Task 10.3
- **Expected Files Affected:**
  - `packages/shared/src/schemas/admin.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 10.5 — Harden Authenticated Mutation Edge Functions with Rate Limiting

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §5
- **Dependencies:** Task 10.3
- **Expected Files Affected:**
  - `supabase/functions/create-booking/index.ts`
  - `supabase/functions/request-fare-change/index.ts`
  - `supabase/functions/create-ride-payment-order/index.ts`
  - `supabase/functions/create-commission-settlement-order/index.ts`
  - `supabase/.env.example` (document optional `AUTH_MUTATION_RATE_LIMIT_MAX`)
- **Implementation Requirements:**
  Add per-user `enforceRateLimit(serviceClient, { scope, identifier: user.id, maxRequests, windowSeconds: 600 })` right after authentication (default `30` requests / 10 min, env-overridable via `AUTH_MUTATION_RATE_LIMIT_MAX`).
- **Verification Commands:** `pnpm backend:typecheck`

### Task 10.6 — Author Production Readiness & Operations Runbook

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §6 (Item 2)
- **Dependencies:** Task 10.3, Task 10.5
- **Expected Files Affected:**
  - `docs/production-readiness.md`
- **Implementation Requirements:**
  Document pre-launch secret/mock-flag verification, structured logging & alerting triggers, Supabase backup & PITR restore drill steps, `pg_cron` job checks, and manual dispatch / helpline / offline-settlement SOPs.

### Task 10.7 — Write Unit Tests for `@workspace/shared` Admin Schemas

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §6, §7
- **Dependencies:** Task 10.4
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/admin-schemas.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 10.8 — Write Admin, Security Regression & Concurrency Integration Tests

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §7, §8
- **Dependencies:** Task 10.5, Task 10.7
- **Expected Files Affected:**
  - `supabase/tests/integration/admin_and_hardening.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-10-admin-analytics-and-hardening.md` §7 against live local Supabase + served Edge Functions:
  1. Non-admin denied (`403 FORBIDDEN`) on every Phase 10 admin RPC; `anon` & `authenticated` denied on `cleanup_expired_backend_state` and `backend_security_audit_snapshot`.
  2. `backend_security_audit_snapshot()` confirms `all_rls_enabled === true` and `tables_without_rls.length === 0`.
  3. `admin_get_dashboard_stats`: verifies exact counts, paise sums, daily series buckets, and average rating against seeded data, plus rejects inverted/oversized date ranges (`400`).
  4. `admin_update_service_settings`: rejects unknown keys & invalid radius combinations, updates pricing/commission/80G settings, writes `audit_logs`, triggers live `is_dues_blocked` & `is_online` sync when `max_unpaid_cash_rides` changes, and immediately changes `estimate_ambulance_fare` output (restoring seed defaults cleanly on teardown).
  5. `admin_list_riders`, `admin_list_bookings`, `admin_list_financial_records` (all 4 types), and `admin_list_operations_queue` (all 5 types): verifies pagination, search/status/date/80G/blood-group filtering, and rejects SQL-injection strings in `p_sort_by` / invalid type names (`400 VALIDATION_ERROR`).
  6. `cleanup_expired_backend_state()` removes expired `idempotency_keys` and old `rate_limits` while keeping active rows intact.
  7. Authenticated rate-limit check proves `429 RATE_LIMIT_EXCEEDED` on `create-booking` when user's rate-limit bucket is at cap.
  8. Parallel concurrency sanity test (`Promise.all` across stats, paginated queries, and fare estimates) completes with zero errors.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 10.9 — Run Full `pnpm backend:verify` Across All 10 Phases

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §8
- **Dependencies:** Tasks 10.1–10.8
- **Verification Commands:** `pnpm backend:verify`
- **Completion Criteria:** Full DB reset (Phases 1–10), `db:types`, `@workspace/shared` + Deno typechecks, all unit/parity tests, and all Phase 1–10 integration tests pass with exit code `0`.

### Task 10.10 — Final Backend-Only Boundary Audit & Full Backend Completion Report

- **Spec Reference:** `specs/phase-10-admin-analytics-and-hardening.md` §2, §8
- **Dependencies:** Task 10.9
- **Verification Commands:**
  ```bash
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** Boundary check outputs `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-10.md` are marked `[x]`, and the filled final report below is delivered directly to the user.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 10 & Full Backend Completion Report — Admin APIs, Analytics & Production Hardening

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Phase 10 Tasks Completed:** 10 / 10
- **All Backend Phases Complete:** Phases 1, 2, 3, 3b, 4, 5, 6, 7, 8, 9, 10
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/...`
- `packages/shared/src/schemas/admin.ts`, `database.types.ts`
- `docs/production-readiness.md`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                                        | Command                             | Result    | Summary                                      |
| :------------------------------------------- | :---------------------------------- | :-------- | :------------------------------------------- |
| Full DB Reset (Phases 1–10)                  | `pnpm supabase:reset`               | PASS/FAIL | All migrations & seed applied cleanly        |
| 100% RLS Audit                               | `backend_security_audit_snapshot()` | PASS/FAIL | X/X public tables RLS-enabled, 0 unprotected |
| DB Type Generation                           | `pnpm db:types`                     | PASS/FAIL | Regenerated `database.types.ts`              |
| Shared & Deno Typecheck                      | `pnpm backend:typecheck`            | PASS/FAIL | 0 errors                                     |
| Unit & Error-Code Parity Tests               | `pnpm backend:test:unit`            | PASS/FAIL | X passed, 0 failed                           |
| Full Phase 1–10 Integration & Security Tests | `pnpm backend:test:integration`     | PASS/FAIL | X passed, 0 failed                           |
| Master Pipeline                              | `pnpm backend:verify`               | PASS/FAIL | Exit code 0                                  |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Production & Frontend Handoff Readiness

- Confirm the complete 10-phase Supabase backend and `@workspace/shared` contracts are verified, hardened, and ready for Next.js (`apps/web`) and Expo (`apps/mobile`) integration.
```
