# Phase 5 Tasks — Online Ride Payments, Rider Commission Settlements & Public 80G Donations (Razorpay)

> **Historical baseline · Phase 05.** Preserve payments and donations. Adapt fare snapshots and reconciliation in 17–18. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-05-payments-commissions-and-donations.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/005`, `docs/decisions/006`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Autonomous Agent Execution Protocol

1. **Read First:** Read `AGENTS.md`, `.agents/skills/dhairya-repo-architecture/SKILL.md`, `.agents/skills/supabase-postgres-best-practices/SKILL.md`, `docs/database-design.md`, `docs/api-contracts.md`, and `specs/phase-05-payments-commissions-and-donations.md`.
2. **Execute Sequentially:** Complete Tasks `5.1` through `5.10` in order. Never edit Phase 1–4 migration files.
3. **Auto-Verify Every Task:** Run each task's verification commands immediately after implementation and fix any failures before continuing.
4. **Update Status Live:** Check off `[ ]` -> `[x]` in the Progress Tracker below as each task passes.
5. **Final Audit & Direct Report:** After Task `5.10` passes, output the filled **Phase 5 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 5.1:** Create Phase 5 Migration 1 — Anonymous Idempotency Index & Atomic `service_role` Settlement RPCs (`ride_payments`, `rider_commission_settlements`, `donations`)
- [x] **Task 5.2:** Create Phase 5 Migration 2 — Audited `admin_record_rider_commission_settlement` & Public `get_donation_receipt` RPCs
- [x] **Task 5.3:** Add `@workspace/shared` Payment & Donation Zod Schemas + Regenerate Database Types (`pnpm db:types`)
- [x] **Task 5.4:** Implement Shared Edge Function Utilities (`_shared/idempotency.ts`, `_shared/razorpay.ts`, `_shared/env.ts` mock guard) & Update `supabase/.env.example`
- [x] **Task 5.5:** Implement Order Creation Edge Functions (`create-ride-payment-order`, `create-commission-settlement-order`, `create-donation-order`)
- [x] **Task 5.6:** Implement Unified `razorpay-webhook` & `reconcile-razorpay-order` Edge Functions + Update `supabase/config.toml`
- [x] **Task 5.7:** Write Unit Tests for `@workspace/shared` Payment/80G Schemas & Deno `_shared/razorpay.ts` + `_shared/idempotency.ts`
- [x] **Task 5.8:** Configure Local Test Env for `RAZORPAY_MOCK_MODE=true` & `RAZORPAY_WEBHOOK_SECRET` in Integration Runner
- [x] **Task 5.9:** Write Comprehensive End-to-End Integration Test Suite (`supabase/tests/integration/payments_and_donations.test.ts`)
- [x] **Task 5.10:** Run Full `pnpm backend:verify`, Boundary Audit & Deliver Phase 5 Completion Report

---

## Detailed Task Breakdown

### Task 5.1 — Migration 1: Anonymous Idempotency Index & Atomic Capture/Failure RPCs

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §4.1, §4.2
- **Dependencies:** Phase 4 complete
- **Expected Files Affected:** `supabase/migrations/<ts1>_phase05_payment_settlement_rpcs.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase05_payment_settlement_rpcs`.
  2. Create partial unique index `idx_idempotency_keys_anon_unique` on `public.idempotency_keys (scope, idempotency_key) WHERE actor_id IS NULL`.
  3. Implement all 6 `service_role`-only RPCs (`settle_ride_payment_capture`, `settle_ride_payment_failure`, `settle_commission_payment_capture`, `settle_commission_payment_failure`, `settle_donation_capture`, `settle_donation_failure`) with `FOR UPDATE` locking, idempotency checks, amount integrity checks, out-of-order failure protection, atomic `donation_receipt_seq` receipt numbering, and immutable `rider_commission_ledger` entries.
  4. Revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` on all 6 RPCs; grant strictly to `service_role`.
- **Verification Commands:** `pnpm supabase:reset`

### Task 5.2 — Migration 2: Admin Manual Settlement & Public Donation Receipt RPCs

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §4.3, §4.4
- **Dependencies:** Task 5.1
- **Expected Files Affected:** `supabase/migrations/<ts2>_phase05_admin_settlement_and_receipts.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase05_admin_settlement_and_receipts`.
  2. Implement `public.admin_record_rider_commission_settlement(p_rider_id, p_amount_paise, p_notes)` (`authenticated`, `service_role`) enforcing active admin role, partial/full dues deduction, full-settlement unblocking, `rider_commission_ledger` insert, and `write_audit_log(...)`.
  3. Implement `public.get_donation_receipt(p_donation_id, p_razorpay_order_id)` (`anon`, `authenticated`, `service_role`) enforcing exact ID + order match on `captured` donations, masking `donor_pan` to `XXXXX1234X`, and returning NGO 80G registration fields without leaking email/phone/raw PAN.
- **Verification Commands:** `pnpm supabase:reset`

### Task 5.3 — Update `@workspace/shared` Payment/80G Schemas & Regenerate DB Types

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §6
- **Dependencies:** Task 5.2
- **Expected Files Affected:**
  - `packages/shared/src/schemas/payment.ts`
  - `packages/shared/src/schemas/index.ts`, `packages/shared/src/index.ts`
  - `packages/shared/src/types/database.types.ts` (generated via `pnpm db:types`)
- **Verification Commands:** `pnpm db:types && pnpm --filter @workspace/shared typecheck`

### Task 5.4 — Implement `_shared/idempotency.ts`, `_shared/razorpay.ts` & Env Guard

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §5.1
- **Dependencies:** Task 5.1
- **Expected Files Affected:**
  - `supabase/functions/_shared/env.ts` (add `isRazorpayMockModeEnabled()`)
  - `supabase/functions/_shared/idempotency.ts`
  - `supabase/functions/_shared/razorpay.ts`
  - `supabase/.env.example` (add `RAZORPAY_MOCK_MODE=false`)
- **Verification Commands:** `deno check --config supabase/functions/deno.json supabase/functions/_shared/*.ts`

### Task 5.5 — Implement Order Creation Edge Functions

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §5.2–§5.4
- **Dependencies:** Task 5.3, Task 5.4
- **Expected Files Affected:**
  - `supabase/functions/create-ride-payment-order/index.ts`
  - `supabase/functions/create-commission-settlement-order/index.ts`
  - `supabase/functions/create-donation-order/index.ts`
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json \
    supabase/functions/create-ride-payment-order/index.ts \
    supabase/functions/create-commission-settlement-order/index.ts \
    supabase/functions/create-donation-order/index.ts
  ```

### Task 5.6 — Implement `razorpay-webhook`, `reconcile-razorpay-order` & Update `supabase/config.toml`

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §5.5, §5.6
- **Dependencies:** Task 5.5
- **Expected Files Affected:**
  - `supabase/functions/razorpay-webhook/index.ts`
  - `supabase/functions/reconcile-razorpay-order/index.ts`
  - `supabase/config.toml` (add `verify_jwt = false` entries for all 5 Phase 5 Edge Functions)
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json \
    supabase/functions/razorpay-webhook/index.ts \
    supabase/functions/reconcile-razorpay-order/index.ts
  ```

### Task 5.7 — Implement Unit Tests for Payment/80G Schemas, Razorpay & Idempotency

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §7, §8
- **Dependencies:** Task 5.3, Task 5.4
- **Expected Files Affected:**
  - `packages/shared/src/__tests__/payment-schemas.test.ts`
  - `supabase/tests/unit/razorpay_idempotency.test.ts`
- **Verification Commands:** `pnpm backend:test:unit`

### Task 5.8 — Configure Local Test Env for Integration Runner

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §2 (Item 4), §5.1
- **Dependencies:** Task 5.6
- **Expected Files Affected:**
  - `supabase/scripts/run-integration-tests.*` (pass `RAZORPAY_MOCK_MODE=true`, `RAZORPAY_KEY_ID=rzp_test_local`, `RAZORPAY_KEY_SECRET=local_test_secret`, `RAZORPAY_WEBHOOK_SECRET=local_test_webhook_secret` strictly when serving locally under `APP_ENV=local`)
- **Completion Criteria:** Integration runner starts all Phase 1–5 Edge Functions cleanly with local test config and tears down cleanly on exit.

### Task 5.9 — Implement End-to-End Integration Tests (`payments_and_donations.test.ts`)

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §7, §8
- **Dependencies:** Task 5.7, Task 5.8
- **Expected Files Affected:**
  - `supabase/tests/integration/payments_and_donations.test.ts`
- **Implementation Requirements:**
  Verify every scenario in `specs/phase-05-payments-commissions-and-donations.md` §7 against live local Supabase + served Edge Functions, explicitly testing:
  1. **Online Ride Payment Flow:** Create order with `Idempotency-Key` (replay identical + `409 IDEMPOTENCY_CONFLICT` on mismatched payload) -> reject forged webhook signature (`401`) -> reject tampered amount -> process valid signed `payment.captured` webhook -> verify `ride_payments.status = 'captured'`, `bookings.commission_settled = true`, `riders.online_earnings_payable_paise` credited, `unpaid_cash_rides_count` unchanged, `online_ride_commission` ledger row written -> replay same webhook event (`200 { duplicate: true }`, zero double-credit) -> verify out-of-order `payment.failed` ignored after capture.
  2. **Rider Commission Settlement & Unblocking Flow:** Seed blocked rider (`unpaid_cash_rides_count = 5`, `commission_due_paise = 2500`, `is_dues_blocked = true`) -> confirm `set_rider_online_status(true)` fails with `COMMISSION_DUES_LIMIT_REACHED` -> create settlement order via `create-commission-settlement-order` -> process signed `payment.captured` webhook -> verify `commission_due_paise = 0`, `unpaid_cash_rides_count = 0`, `is_dues_blocked = false`, `settlement_payment` ledger row created -> confirm `set_rider_online_status(true)` now SUCCEEDS.
  3. **Admin Manual Commission Settlement:** Non-admin denied (`FORBIDDEN`) -> partial manual settlement reduces dues without unblocking -> final manual settlement clears dues, lifts block, writes `rider_commission_ledger` AND `audit_logs`.
  4. **Public Monetary Donations (80G & Non-80G):**
     - `requires_80g = true` without PAN/address rejected (`400 VALIDATION_ERROR`).
     - Anonymous `create-donation-order` with `Idempotency-Key` replays cleanly and blocks mismatched payload (`409`).
     - Valid 80G donation captured via signed webhook -> generates `DF-80G-YYYY-NNNNNN` -> `get_donation_receipt` returns masked PAN `XXXXX1234X` + NGO 80G details -> mismatched order ID returns `404`.
     - Valid non-80G anonymous donation captured via signed webhook -> generates `DF-DON-YYYY-NNNNNN` -> `get_donation_receipt` succeeds with `donor_pan_masked: null`.
  5. **Reconciliation & Security:** `reconcile-razorpay-order` denies unrelated user (`403 FORBIDDEN`) and reconciles cleanly for owner/admin; direct `anon`/`authenticated` calls to `settle_*_capture` RPCs are denied.
- **Verification Commands:** `pnpm backend:test:integration`

### Task 5.10 — Run Full `pnpm backend:verify`, Boundary Audit & Final Report

- **Spec Reference:** `specs/phase-05-payments-commissions-and-donations.md` §8
- **Dependencies:** Tasks 5.1–5.9
- **Verification Commands:**
  ```bash
  pnpm backend:verify
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** `pnpm backend:verify` exits `0`, boundary check outputs `BOUNDARY CLEAN`, all checkboxes in `tasks/phase-05.md` are marked `[x]`, and the final completion report is delivered.

---

## Mandatory Final Completion Report Template

```markdown
# Phase 5 Completion Report — Online Ride Payments, Rider Commission Settlements & Public 80G Donations

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 10 / 10
- **Backend-Only Boundary Check (`apps/web`, `apps/mobile`, `packages/ui`):** CLEAN (0 frontend files touched)

## 2. Files Created / Modified

- `supabase/migrations/...`
- `supabase/functions/_shared/...`
- `supabase/functions/create-ride-payment-order/index.ts`
- `supabase/functions/create-commission-settlement-order/index.ts`
- `supabase/functions/create-donation-order/index.ts`
- `supabase/functions/razorpay-webhook/index.ts`
- `supabase/functions/reconcile-razorpay-order/index.ts`
- `packages/shared/src/...`
- `supabase/tests/...`

## 3. Automated Verification Results

| Check                          | Command                         | Result    | Summary                              |
| :----------------------------- | :------------------------------ | :-------- | :----------------------------------- |
| Full DB Reset                  | `pnpm supabase:reset`           | PASS/FAIL | Phase 1–5 migrations applied cleanly |
| DB Type Generation             | `pnpm db:types`                 | PASS/FAIL | Regenerated `database.types.ts`      |
| Shared & Deno Typecheck        | `pnpm backend:typecheck`        | PASS/FAIL | 0 errors                             |
| Unit & Error-Code Parity Tests | `pnpm backend:test:unit`        | PASS/FAIL | X passed, 0 failed                   |
| Phase 1–5 Integration Tests    | `pnpm backend:test:integration` | PASS/FAIL | X passed, 0 failed                   |
| Master Pipeline                | `pnpm backend:verify`           | PASS/FAIL | Exit code 0                          |

## 4. Deviations, Decisions, or Blockers (If Any)

- Note any repo-specific details handled.

## 5. Readiness for Phase 6

- Confirm Razorpay online ride payments, rider commission settlements/unblocking, public 80G donations, HMAC webhooks, and idempotency are verified and ready for Phase 6 (Per-KM Fare Estimation, Ambulance Booking & Atomic Dispatch).
```
