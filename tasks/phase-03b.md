# Phase 3b Tasks — Forward Alignment for Per-Ride Commission, Dues Cap & Per-KM Pricing

> **Historical baseline · Phase 03b.** Retain commission settings and ledger semantics. Replace global V2 pricing in 12, 16 and 17. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-03b-commission-pricing-alignment.md`  
> **Architecture References:** `docs/decisions/006-commission-pricing-and-online-ride-payments.md`, `docs/database-design.md`, `docs/api-contracts.md`, `specs/phase-03-auth-and-profiles.md`
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Progress Tracker

- [x] **Task 3b.1:** Create Forward-Only Alignment Migration (`phase03b_commission_pricing_alignment`)
- [x] **Task 3b.2:** Update `supabase/seed.sql` for Per-KM Pricing & Commission Defaults
- [x] **Task 3b.3:** Update Canonical Error Codes, Domain Constants, Profile Schemas & Regenerate DB Types
- [x] **Task 3b.4:** Update Phase 2 & Phase 3 Unit/Integration Tests & Run `pnpm backend:verify`

---

## Detailed Task Breakdown

### Task 3b.1 — Create Forward-Only Alignment Migration

- **Spec Reference:** `specs/phase-03b-commission-pricing-alignment.md` §3.1
- **Expected Files Affected:**
  - `supabase/migrations/<ts>_phase03b_commission_pricing_alignment.sql`
- **Implementation Requirements:**
  1. Generate via `supabase migration new phase03b_commission_pricing_alignment`.
  2. Implement all 8 items in `specs/phase-03b-commission-pricing-alignment.md` §3.1 without editing any prior Phase 1–3 migration file.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset
  ```
- **Completion Criteria:** `pnpm supabase:reset` succeeds cleanly and the end-of-migration RLS completeness check passes.

### Task 3b.2 — Update `supabase/seed.sql`

- **Spec Reference:** `specs/phase-03b-commission-pricing-alignment.md` §3.2
- **Expected Files Affected:**
  - `supabase/seed.sql`
- **Implementation Requirements:**
  1. Replace legacy subscription columns in `service_settings` seed with `commission_rate_bps = 200`, `max_unpaid_cash_rides = 5`, `per_km_rate_paise = 1000`, `base_fare_paise = 0`, `minimum_fare_paise = 0`, `road_distance_multiplier = 1.0`.
- **Verification Commands:**
  ```bash
  pnpm supabase:reset && pnpm supabase:reset
  ```
- **Completion Criteria:** Repeated resets pass idempotently.

### Task 3b.3 — Update `@workspace/shared`, Edge Function Error Codes & Regenerate DB Types

- **Spec Reference:** `specs/phase-03b-commission-pricing-alignment.md` §3.3
- **Expected Files Affected:**
  - `packages/shared/src/constants/error-codes.ts`
  - `supabase/functions/_shared/error-codes.ts`
  - `packages/shared/src/constants/domain.ts`
  - `packages/shared/src/schemas/primitives.ts`
  - `packages/shared/src/schemas/profile.ts`
  - `packages/shared/src/types/database.types.ts` (via `pnpm db:types`)
- **Implementation Requirements:**
  1. Replace `SUBSCRIPTION_REQUIRED` with `COMMISSION_DUES_LIMIT_REACHED` (`403`) in both shared and Deno error-code modules.
  2. Update `domain.ts`, `primitives.ts`, and `profile.ts` per §3.3.
  3. Run `pnpm db:types`.
- **Verification Commands:**
  ```bash
  pnpm db:types
  pnpm backend:typecheck
  ```
- **Completion Criteria:** Typecheck and DB type generation pass with 0 errors.

### Task 3b.4 — Update Existing Unit & Integration Tests & Verify

- **Spec Reference:** `specs/phase-03b-commission-pricing-alignment.md` §3.4, §4
- **Expected Files Affected:**
  - Existing unit tests in `packages/shared/src/**/__tests__/` and `supabase/tests/unit/`
  - Existing integration tests in `supabase/tests/integration/`
  - `tasks/phase-03b.md` (mark checkboxes `[x]`)
- **Implementation Requirements:**
  1. Update any assertions referencing `SUBSCRIPTION_REQUIRED` or old subscription fields.
  2. Add tests verifying `guard_rider_protected_columns()` on commission/dues columns, `rider_commission_ledger` immutability, RLS on `ride_payments` / `rider_commission_settlements` / `rider_commission_ledger`, `public_service_settings` pricing fields, and updated `get_my_session_context()`.
  3. Run `pnpm backend:verify` and confirm zero touched files under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
- **Verification Commands:**
  ```bash
  pnpm backend:verify
  git status --porcelain | grep -E "^.. (apps/web|apps/mobile|packages/ui)/" && echo "BOUNDARY VIOLATION" && exit 1 || echo "BOUNDARY CLEAN"
  ```
- **Completion Criteria:** `pnpm backend:verify` exits `0` and boundary check prints `BOUNDARY CLEAN`.
