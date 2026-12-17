# Phase 3b Specification — Forward Alignment for Per-Ride Commission, Dues Cap, Online Ride Payments & Per-KM Pricing

> **Historical baseline · Phase 03b.** Retain commission settings and ledger semantics. Replace global V2 pricing in 12, 16 and 17. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 03b (Forward-Only Alignment Migration between Phase 3 and Phase 4)  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3 Complete; `docs/decisions/006-commission-pricing-and-online-ride-payments.md`, updated `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `specs/phase-03-auth-and-profiles.md`
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Cleanly transition the already-implemented Phase 2 and Phase 3 database schema, triggers, views, seed data, `get_my_session_context()` RPC, canonical error codes, `@workspace/shared` contracts, and existing integration tests from **monthly rider subscriptions** to **ADR-006 (admin-configured per-ride commission, cash-ride unpaid limits, online ride payments via Razorpay, and per-kilometer fare estimation)**—strictly via forward-only migrations without editing any prior Phase 1–3 migration files.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never edit already-applied Phase 1, Phase 2, or Phase 3 `.sql` files in `supabase/migrations/`. Add one clean timestamped alignment migration file in `supabase/migrations/`.
3. **Zero Drift:** `packages/shared/src/constants/error-codes.ts` and `supabase/functions/_shared/error-codes.ts` must stay 100% identical (verified by the existing parity test).
4. **Generated Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types`.

---

## 3. Exact Schema, RPC & Seed Changes

### 3.1 Forward Migration (`<ts>_phase03b_commission_pricing_alignment.sql`)

1. **New Enums (Idempotent `DO $$` blocks):**
   - `public.ride_payment_method`: `('cash', 'online')`
   - `public.commission_ledger_entry_type`: `('cash_ride_commission', 'online_ride_commission', 'settlement_payment', 'admin_adjustment')`
   - `public.commission_settlement_method`: `('razorpay_online', 'admin_manual')`
2. **Drop Legacy Monthly Subscription Artifacts:**
   - `DROP TABLE IF EXISTS public.subscription_payments;`
   - `DROP TABLE IF EXISTS public.rider_subscriptions;`
3. **Update `public.riders` & `guard_rider_protected_columns()`:**
   - Drop `subscription_status` and `subscription_valid_until` columns from `public.riders`.
   - `DROP TYPE IF EXISTS public.subscription_status;`
   - Add protected accounting columns to `public.riders`:
     - `unpaid_cash_rides_count integer NOT NULL DEFAULT 0 CHECK (unpaid_cash_rides_count >= 0)`
     - `commission_due_paise bigint NOT NULL DEFAULT 0 CHECK (commission_due_paise >= 0)`
     - `online_earnings_payable_paise bigint NOT NULL DEFAULT 0 CHECK (online_earnings_payable_paise >= 0)`
     - `is_dues_blocked boolean NOT NULL DEFAULT false`
     - `last_commission_settled_at timestamptz`
   - Replace `public.guard_rider_protected_columns()` so it rejects non-service / non-bypass client writes to: `approval_status`, `approved_by`, `approved_at`, `suspension_reason`, `unpaid_cash_rides_count`, `commission_due_paise`, `online_earnings_payable_paise`, `is_dues_blocked`, and `last_commission_settled_at`.
4. **Update `public.service_settings` & `public.public_service_settings` View:**
   - Drop `public.public_service_settings` view first (so column drops succeed cleanly).
   - Drop `active_razorpay_plan_id` and `monthly_subscription_amount_paise` from `public.service_settings`.
   - Add pricing & commission columns to `public.service_settings`:
     - `commission_rate_bps integer NOT NULL DEFAULT 200 CHECK (commission_rate_bps BETWEEN 0 AND 5000)`
     - `max_unpaid_cash_rides smallint NOT NULL DEFAULT 5 CHECK (max_unpaid_cash_rides BETWEEN 1 AND 100)`
     - `per_km_rate_paise integer NOT NULL DEFAULT 1000 CHECK (per_km_rate_paise >= 0)`
     - `base_fare_paise integer NOT NULL DEFAULT 0 CHECK (base_fare_paise >= 0)`
     - `minimum_fare_paise integer NOT NULL DEFAULT 0 CHECK (minimum_fare_paise >= 0)`
     - `road_distance_multiplier real NOT NULL DEFAULT 1.0 CHECK (road_distance_multiplier BETWEEN 1.0 AND 3.0)`
   - Recreate `public.public_service_settings` view exposing: `city_name`, `emergency_phone`, `per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`, `road_distance_multiplier`, `donation_preset_amounts_paise`, `ngo_80g_registration_number`, `idle_location_interval_seconds`, `active_ride_location_interval_seconds`, and grant `SELECT` to `anon, authenticated`.
5. **Update `public.bookings`:**
   - Add columns:
     - `payment_method public.ride_payment_method NOT NULL DEFAULT 'cash'`
     - `ride_payment_status public.payment_status`
     - `estimated_distance_meters integer NOT NULL DEFAULT 0 CHECK (estimated_distance_meters >= 0)`
     - `per_km_rate_paise_snapshot integer NOT NULL DEFAULT 0 CHECK (per_km_rate_paise_snapshot >= 0)`
     - `base_fare_paise_snapshot integer NOT NULL DEFAULT 0 CHECK (base_fare_paise_snapshot >= 0)`
     - `estimated_fare_paise integer NOT NULL DEFAULT 0 CHECK (estimated_fare_paise >= 0)`
     - `commission_rate_bps_snapshot integer NOT NULL DEFAULT 0 CHECK (commission_rate_bps_snapshot BETWEEN 0 AND 5000)`
     - `commission_amount_paise integer NOT NULL DEFAULT 0 CHECK (commission_amount_paise >= 0)`
     - `commission_settled boolean NOT NULL DEFAULT false`
6. **Create New Commission & Online Ride Payment Tables (with Indexes, Triggers & RLS):**
   - `public.ride_payments` (per `docs/database-design.md` §3.4):
     - Check constraint `gross_amount_paise = commission_amount_paise + rider_net_amount_paise`.
     - Partial unique index `idx_ride_payments_one_captured_per_booking` on `(booking_id) WHERE status = 'captured'`.
     - `set_updated_at()` trigger.
     - RLS enabled: `user` `SELECT` own (`user_id = auth.uid()`), `rider` `SELECT` assigned rides (`rider_id = public.auth_current_rider_id()`), `admin` `SELECT` all.
   - `public.rider_commission_settlements` (per `docs/database-design.md` §3.4):
     - Check constraints: `settlement_method <> 'razorpay_online' OR razorpay_order_id IS NOT NULL`, `settlement_method <> 'admin_manual' OR recorded_by_admin_id IS NOT NULL`.
     - Partial unique index `idx_rider_commission_settlements_one_open_order` on `(rider_id) WHERE settlement_method = 'razorpay_online' AND status IN ('created', 'authorized')`.
     - `set_updated_at()` trigger.
     - RLS enabled: `rider` `SELECT` own (`rider_id = public.auth_current_rider_id()`), `admin` `SELECT` all.
   - `public.rider_commission_ledger` (per `docs/database-design.md` §3.4):
     - Immutable trigger `guard_commission_ledger_immutable()` rejecting `UPDATE` and `DELETE` (`[FORBIDDEN]`).
     - Index on `(rider_id, created_at DESC)`.
     - RLS enabled: `rider` `SELECT` own (`rider_id = public.auth_current_rider_id()`), `admin` `SELECT` all.
7. **Update Phase 3 Functions:**
   - Replace `public.get_my_session_context()` so the `rider` object returns `id`, `approval_status`, `is_online`, `unpaid_cash_rides_count`, `commission_due_paise`, `online_earnings_payable_paise`, `is_dues_blocked`, `last_commission_settled_at`, `vehicle_number`, `vehicle_type`.
   - Ensure `public.handle_auth_user_updated()` normalizes empty strings to `NULL` via `NULLIF(...)` before updating `public.profiles`.
8. **End-of-Migration RLS Completeness Assertion:**
   - Assert via `DO $$` that zero tables in `public` have `relrowsecurity = false`.

### 3.2 Update `supabase/seed.sql`

- Remove any legacy `active_razorpay_plan_id` / `monthly_subscription_amount_paise` columns from the `service_settings` seed statement and populate:
  - `commission_rate_bps = 200` (2%)
  - `max_unpaid_cash_rides = 5`
  - `per_km_rate_paise = 1000` (₹10/km)
  - `base_fare_paise = 0`
  - `minimum_fare_paise = 0`
  - `road_distance_multiplier = 1.0`

### 3.3 Update `@workspace/shared` & `supabase/functions/_shared/error-codes.ts`

- Replace `SUBSCRIPTION_REQUIRED` with `COMMISSION_DUES_LIMIT_REACHED` (`403`) in both `packages/shared/src/constants/error-codes.ts` and `supabase/functions/_shared/error-codes.ts`.
- Update `packages/shared/src/constants/domain.ts`:
  - Remove `SUBSCRIPTION_STATUSES`.
  - Export `RIDE_PAYMENT_METHODS`, `COMMISSION_LEDGER_ENTRY_TYPES`, `COMMISSION_SETTLEMENT_METHODS`.
  - Add `DEFAULT_COMMISSION_RATE_BPS: 200`, `DEFAULT_MAX_UNPAID_CASH_RIDES: 5`, `DEFAULT_PER_KM_RATE_PAISE: 1000` to `DEFAULT_OPERATIONAL_CONFIG`.
- Update `packages/shared/src/schemas/primitives.ts`: add `commissionRateBpsSchema` (`z.number().int().min(0).max(5000)`).
- Update `packages/shared/src/schemas/profile.ts`: update `sessionRiderSummarySchema` to match the updated `get_my_session_context()` rider fields.
- Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types`.

### 3.4 Update Existing Phase 2 & Phase 3 Tests

- Update unit tests in `packages/shared/` and `supabase/tests/unit/` referencing `SUBSCRIPTION_REQUIRED` or old `sessionRiderSummarySchema` fields.
- Update Phase 2 (`database_rls.test.ts`) and Phase 3 integration tests to verify:
  - `guard_rider_protected_columns()` blocks riders from editing `commission_due_paise`, `unpaid_cash_rides_count`, `is_dues_blocked`, and `online_earnings_payable_paise`.
  - `rider_commission_ledger` rejects `UPDATE` and `DELETE`.
  - RLS isolation on `ride_payments`, `rider_commission_settlements`, and `rider_commission_ledger` (`userB` cannot read `userA`'s ride payments; `riderB` cannot read `riderA`'s settlements/ledger; `admin` can read all).
  - `public_service_settings` exposes `per_km_rate_paise`, `base_fare_paise`, and `minimum_fare_paise`.
  - `get_my_session_context()` returns the updated `rider` commission fields and parses cleanly against `sessionContextSchema`.

---

## 4. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies Phase 1–3b migrations and updated `supabase/seed.sql` cleanly with exit code `0` and 100% RLS enabled.
2. `pnpm db:types` regenerates `database.types.ts` with zero references to `rider_subscriptions`, `subscription_payments`, or `subscription_status`, and includes `ride_payments`, `rider_commission_settlements`, and `rider_commission_ledger`.
3. `pnpm backend:verify` passes 100% (typecheck, error-code parity test, unit tests, and all Phase 1–3b integration tests).
4. Zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
