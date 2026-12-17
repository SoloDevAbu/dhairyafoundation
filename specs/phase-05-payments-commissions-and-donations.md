# Phase 5 Specification — Online Ride Payments, Rider Commission Settlements & Public 80G Donations (Razorpay)

> **Historical baseline · Phase 05.** Preserve payments and donations. Adapt fare snapshots and reconciliation in 17–18. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 05 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b, Phase 4 Complete; `docs/architecture.md` (§5.5, §5.8), `docs/database-design.md` (§3.4, §3.5, §4.2), `docs/api-contracts.md` (§5 Phase 5), `docs/decisions/005`, `docs/decisions/006`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete, tamper-proof Razorpay Orders & Webhook payment subsystem supporting all three financial flows on one unified pipeline:

1. **Online Ambulance Ride Payments (`ride_payments`):** Users pay for `payment_method = 'online'` rides via Razorpay Order; on verified webhook capture, the NGO deducts its snapshotted commission (`commission_rate_bps_snapshot`), credits `rider_net_amount_paise` to `riders.online_earnings_payable_paise`, marks `bookings.commission_settled = true`, and writes an immutable `rider_commission_ledger` entry without incrementing `unpaid_cash_rides_count`.
2. **Rider Cash-Ride Commission Settlements (`rider_commission_settlements`):** Riders settle accumulated cash-ride commission dues via Razorpay Order (or audited admin manual recording); full settlement clears `commission_due_paise`, resets `unpaid_cash_rides_count = 0`, lifts `is_dues_blocked = false`, and unblocks the rider for new bookings.
3. **Public Monetary Donations with Optional Section 80G Receipts (`donations`):** Public website visitors (anonymous or logged-in) donate preset or custom amounts via Razorpay Order, with strict server-side Section 80G validation (legal name, Indian PAN, postal address, email/phone) when `requires_80g = true`, monotonic receipt generation (`DF-80G-YYYY-NNNNNN` / `DF-DON-YYYY-NNNNNN`) on verified webhook capture, and safe public receipt lookup with masked PAN.
4. **Shared Reliability Infrastructure:** Reusable `Idempotency-Key` enforcement (`supabase/functions/_shared/idempotency.ts`), constant-time HMAC-SHA256 Razorpay webhook verification (`supabase/functions/_shared/razorpay.ts`), `webhook_events` deduplication, and server-side order reconciliation.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–4 migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **Zero Trust in Client Payment Callbacks:** Neither the web app nor the mobile app can ever mark a ride payment, commission settlement, or donation as `captured`. Capture occurs **strictly** through HMAC-verified `razorpay-webhook`, server-side `reconcile-razorpay-order` against Razorpay's API, or audited `admin_record_rider_commission_settlement` (for offline NGO office cash handover).
4. **Strict Mock-Mode Safety:** `RAZORPAY_MOCK_MODE=true` is permitted **ONLY** when `APP_ENV === 'local'`. Outside `local`, mock mode MUST always evaluate to `false`.
5. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.

---

## 3. Scope

### 3.1 In Scope

1. **Database Foundation & Atomic Payment RPCs (Forward Migrations):**
   - Fix anonymous idempotency uniqueness: partial unique index on `public.idempotency_keys (scope, idempotency_key) WHERE actor_id IS NULL`.
   - `service_role`-only atomic capture & failure RPCs:
     - `public.settle_ride_payment_capture(p_razorpay_order_id, p_razorpay_payment_id, p_amount_paise, p_raw_payload)`
     - `public.settle_ride_payment_failure(p_razorpay_order_id, p_razorpay_payment_id, p_failure_reason, p_raw_payload)`
     - `public.settle_commission_payment_capture(p_razorpay_order_id, p_razorpay_payment_id, p_amount_paise, p_raw_payload)`
     - `public.settle_commission_payment_failure(p_razorpay_order_id, p_razorpay_payment_id, p_failure_reason, p_raw_payload)`
     - `public.settle_donation_capture(p_razorpay_order_id, p_razorpay_payment_id, p_amount_paise, p_raw_payload)`
     - `public.settle_donation_failure(p_razorpay_order_id, p_razorpay_payment_id, p_failure_reason, p_raw_payload)`
   - Audited Admin Manual Commission Settlement RPC:
     - `public.admin_record_rider_commission_settlement(p_rider_id, p_amount_paise, p_notes)`
   - Public / Donor / Admin Donation Receipt Lookup RPC:
     - `public.get_donation_receipt(p_donation_id, p_razorpay_order_id)`
2. **Reusable Edge Function Utilities (`supabase/functions/_shared/`):**
   - `supabase/functions/_shared/idempotency.ts` (SHA-256 request payload hashing, replay of cached responses, `409 IDEMPOTENCY_CONFLICT` on mismatched payload, support for both authenticated `actor_id` and anonymous `actor_id = null`).
   - `supabase/functions/_shared/razorpay.ts` (Razorpay Orders REST client, constant-time Web Crypto HMAC-SHA256 webhook signature verifier, `isRazorpayMockModeEnabled()` restricted strictly to `APP_ENV=local`).
   - Update `supabase/functions/_shared/env.ts` to expose `isRazorpayMockModeEnabled()`.
3. **Five Supabase Edge Functions:**
   - `POST /functions/v1/create-ride-payment-order`
   - `POST /functions/v1/create-commission-settlement-order`
   - `POST /functions/v1/create-donation-order`
   - `POST /functions/v1/razorpay-webhook`
   - `POST /functions/v1/reconcile-razorpay-order`
4. **`@workspace/shared` Payment & Donation Contracts:**
   - `packages/shared/src/schemas/payment.ts` exporting all Zod validation schemas (including 80G `.superRefine()` validation) and inferred types.
5. **Automated Unit & Integration Tests:**
   - Shared schema unit tests (`payment-schemas.test.ts`).
   - Deno unit tests (`razorpay_idempotency.test.ts`) covering constant-time HMAC verification, mock-mode env guard, order creation/fetch with mocked `fetch`, and idempotency conflict/replay behavior.
   - Full end-to-end local integration test suite (`supabase/tests/integration/payments_and_donations.test.ts`).

### 3.2 Explicit Out of Scope

- Booking creation, per-km fare calculation, and PostGIS dispatch (**Phase 6**; Phase 5 integration tests seed bookings via `service_role` with `payment_method = 'online'` and `agreed_fare_paise` to test online ride payment capture).
- Automatic cash-ride commission accrual on ride completion (**Phase 7**; Phase 5 tests seed rider cash dues via `service_role` to verify settlement unblocking).
- Sending FCM push notifications or email/PDF receipt attachments after payment capture (**Phase 9**).
- Automated NGO bank payouts to riders for `online_earnings_payable_paise` (v1 tracks accrued `online_earnings_payable_paise` accurately in `riders` and `rider_commission_ledger` for admin settlement/reconciliation).

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;` and raise deterministic `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 Schema Additions (`<ts1>_phase05_payment_helpers_and_indexes.sql`)

- Add partial unique index for anonymous idempotency keys (PostgreSQL treats `NULL`s as distinct in standard unique constraints):
  ```sql
  CREATE UNIQUE INDEX IF NOT EXISTS idx_idempotency_keys_anon_unique
    ON public.idempotency_keys (scope, idempotency_key)
    WHERE actor_id IS NULL;
  ```
- Ensure `public.webhook_events` and `public.idempotency_keys` keep RLS enabled with zero `anon`/`authenticated` policies (`service_role` only).

### 4.2 Atomic Capture & Failure RPCs (`service_role` ONLY)

Revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`; grant `EXECUTE` strictly to `service_role`.

#### A. `public.settle_ride_payment_capture(p_razorpay_order_id text, p_razorpay_payment_id text, p_amount_paise integer, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `public.ride_payments` row matching `razorpay_order_id` `FOR UPDATE` (`[NOT_FOUND]` if absent).
- **Idempotency:** If `ride_payments.status = 'captured'`, return `{ "already_processed": true, "ride_payment": <row> }` without double-crediting `riders.online_earnings_payable_paise` or duplicating `rider_commission_ledger`.
- **Amount Integrity:** If `p_amount_paise IS DISTINCT FROM ride_payments.gross_amount_paise`, raise `[VALIDATION_ERROR] Captured amount does not match expected ride payment amount.`.
- Lock linked `public.bookings` row `FOR UPDATE` and (if `assigned_rider_id` / `rider_id` is non-null) lock linked `public.riders` row `FOR UPDATE`.
- Update `public.ride_payments`: `status = 'captured'`, `razorpay_payment_id = p_razorpay_payment_id`, `paid_at = now()`, `failure_reason = NULL`, `raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)`.
- Update `public.bookings`: `ride_payment_status = 'captured'`, `commission_amount_paise = ride_payments.commission_amount_paise`, `commission_settled = true`.
- If rider is linked (`v_rider_id IS NOT NULL`):
  - Set `app.bypass_column_guard = 'on'` locally.
  - Increment `riders.online_earnings_payable_paise = riders.online_earnings_payable_paise + ride_payments.rider_net_amount_paise` (do **NOT** touch `unpaid_cash_rides_count` or `commission_due_paise`).
  - Insert immutable `public.rider_commission_ledger` row:
    - `entry_type = 'online_ride_commission'`
    - `booking_id = ride_payments.booking_id`
    - `commission_delta_paise = 0`
    - `rider_net_earnings_delta_paise = ride_payments.rider_net_amount_paise`
    - `unpaid_cash_rides_delta = 0`
    - `commission_due_after_paise = rider.commission_due_paise`
    - `unpaid_cash_rides_after = rider.unpaid_cash_rides_count`
    - `notes = 'Online ride payment captured; NGO commission deducted at source'`
- Return `{ "already_processed": false, "ride_payment": <row>, "booking_id": <uuid> }`.

#### B. `public.settle_ride_payment_failure(p_razorpay_order_id text, p_razorpay_payment_id text DEFAULT NULL, p_failure_reason text DEFAULT NULL, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `ride_payments` `FOR UPDATE` (`[NOT_FOUND]` if absent).
- If already `captured`, ignore safely and return `{ "already_processed": true, "ignored_after_capture": true, "ride_payment": <row> }`.
- Update `ride_payments`: `status = 'failed'`, `razorpay_payment_id = COALESCE(p_razorpay_payment_id, razorpay_payment_id)`, `failure_reason = COALESCE(NULLIF(trim(p_failure_reason), ''), 'Payment failed')`, `raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)`.
- Update `bookings.ride_payment_status = 'failed'` ONLY if `bookings.ride_payment_status IS DISTINCT FROM 'captured'`.
- Return `{ "already_processed": false, "ride_payment": <row> }`.

#### C. `public.settle_commission_payment_capture(p_razorpay_order_id text, p_razorpay_payment_id text, p_amount_paise bigint, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `public.rider_commission_settlements` matching `razorpay_order_id` `FOR UPDATE` (`[NOT_FOUND]` if absent).
- **Idempotency:** If `status = 'captured'`, return `{ "already_processed": true, "settlement": <row> }`.
- **Amount Integrity:** If `p_amount_paise IS DISTINCT FROM settlement.amount_paise`, raise `[VALIDATION_ERROR] Captured amount does not match commission settlement order amount.`.
- Lock `public.riders` row (`settlement.rider_id`) `FOR UPDATE` and read `service_settings.max_unpaid_cash_rides` (`id = 1`).
- Update `rider_commission_settlements`: `status = 'captured'`, `razorpay_payment_id = p_razorpay_payment_id`, `paid_at = now()`, `failure_reason = NULL`, `raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)`.
- Compute updated dues:
  - `v_new_due := GREATEST(0, rider.commission_due_paise - settlement.amount_paise)`
  - If `v_new_due = 0`:
    - `v_cleared_rides := rider.unpaid_cash_rides_count`
    - `v_new_unpaid_rides := 0`
    - `v_new_blocked := false`
  - Else (rider accrued additional cash rides after starting checkout):
    - `v_cleared_rides := LEAST(rider.unpaid_cash_rides_count, settlement.rides_covered_count)`
    - `v_new_unpaid_rides := GREATEST(0, rider.unpaid_cash_rides_count - v_cleared_rides)`
    - `v_new_blocked := (v_new_unpaid_rides >= settings.max_unpaid_cash_rides AND v_new_due > 0)`
- Set `app.bypass_column_guard = 'on'` locally and update `public.riders`: `commission_due_paise = v_new_due`, `unpaid_cash_rides_count = v_new_unpaid_rides`, `is_dues_blocked = v_new_blocked`, `last_commission_settled_at = now()`.
- If `v_new_due = 0`, mark all completed unsettled cash bookings for that rider as `commission_settled = true`.
- Insert immutable `public.rider_commission_ledger` entry:
  - `entry_type = 'settlement_payment'`, `settlement_id = settlement.id`, `commission_delta_paise = -settlement.amount_paise`, `rider_net_earnings_delta_paise = 0`, `unpaid_cash_rides_delta = -v_cleared_rides`, `commission_due_after_paise = v_new_due`, `unpaid_cash_rides_after = v_new_unpaid_rides`.
- Return `{ "already_processed": false, "settlement": <row>, "rider_dues": { "commission_due_paise": v_new_due, "unpaid_cash_rides_count": v_new_unpaid_rides, "is_dues_blocked": v_new_blocked } }`.

#### D. `public.settle_commission_payment_failure(p_razorpay_order_id text, p_razorpay_payment_id text DEFAULT NULL, p_failure_reason text DEFAULT NULL, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `rider_commission_settlements` `FOR UPDATE` (`[NOT_FOUND]`).
- If already `captured`, ignore safely and return `{ "already_processed": true, "ignored_after_capture": true, "settlement": <row> }`.
- Update `status = 'failed'`, `razorpay_payment_id`, `failure_reason`, `raw_payload`. Never modifies rider dues or unblock flags.

#### E. `public.settle_donation_capture(p_razorpay_order_id text, p_razorpay_payment_id text, p_amount_paise integer, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `public.donations` matching `razorpay_order_id` `FOR UPDATE` (`[NOT_FOUND]`).
- **Idempotency:** If `status = 'captured'`, return `{ "already_processed": true, "donation": <row> }`.
- **Amount Integrity:** If `p_amount_paise IS DISTINCT FROM donation.amount_paise`, raise `[VALIDATION_ERROR] Captured amount does not match donation order amount.`.
- Generate monotonic receipt number:
  - `v_seq := nextval('public.donation_receipt_seq');`
  - `v_year := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY');`
  - `v_prefix := CASE WHEN donation.requires_80g THEN 'DF-80G-' ELSE 'DF-DON-' END;`
  - `v_receipt_number := v_prefix || v_year || '-' || lpad(v_seq::text, 6, '0');`
- Update `public.donations`: `status = 'captured'`, `razorpay_payment_id = p_razorpay_payment_id`, `receipt_number = v_receipt_number`, `receipt_issued_at = now()`, `captured_at = now()`, `failure_reason = NULL`, `raw_payload = COALESCE(p_raw_payload, '{}'::jsonb)`.
- Return `{ "already_processed": false, "donation": <row>, "receipt_number": v_receipt_number }`.

#### F. `public.settle_donation_failure(p_razorpay_order_id text, p_razorpay_payment_id text DEFAULT NULL, p_failure_reason text DEFAULT NULL, p_raw_payload jsonb DEFAULT '{}'::jsonb)`

- Lock `donations` `FOR UPDATE` (`[NOT_FOUND]`).
- If already `captured`, ignore safely and return `{ "already_processed": true, "ignored_after_capture": true, "donation": <row> }`.
- Update `status = 'failed'`, `razorpay_payment_id`, `failure_reason`, `raw_payload`.

### 4.3 Audited Admin Manual Commission Settlement RPC

`public.admin_record_rider_commission_settlement(p_rider_id uuid, p_amount_paise bigint, p_notes text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - `[VALIDATION_ERROR]` if `p_rider_id IS NULL`, `p_amount_paise IS NULL OR p_amount_paise <= 0`, or `NULLIF(trim(p_notes), '') IS NULL`.
  - Lock `public.riders` `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - If `rider.commission_due_paise <= 0`, raise `[CONFLICT] Rider has no pending commission dues.`.
  - If `p_amount_paise > rider.commission_due_paise`, raise `[VALIDATION_ERROR] Settlement amount cannot exceed rider pending commission dues.`.
- **Behavior:**
  - Compute `v_new_due := rider.commission_due_paise - p_amount_paise`.
  - If `v_new_due = 0`: `v_cleared_rides := rider.unpaid_cash_rides_count`, `v_new_unpaid_rides := 0`, `v_new_blocked := false`; else `v_cleared_rides := 0`, `v_new_unpaid_rides := rider.unpaid_cash_rides_count`, `v_new_blocked := (rider.unpaid_cash_rides_count >= settings.max_unpaid_cash_rides)`.
  - Insert `rider_commission_settlements` (`settlement_method = 'admin_manual'`, `status = 'captured'`, `amount_paise = p_amount_paise`, `rides_covered_count = v_cleared_rides`, `paid_at = now()`, `recorded_by_admin_id = v_actor_id`, `notes = trim(p_notes)`).
  - Set `app.bypass_column_guard = 'on'` locally and update `riders` (`commission_due_paise`, `unpaid_cash_rides_count`, `is_dues_blocked`, `last_commission_settled_at = now()`).
  - If `v_new_due = 0`, mark rider's completed unsettled cash bookings as `commission_settled = true`.
  - Insert `rider_commission_ledger` (`entry_type = 'settlement_payment'`, `created_by = v_actor_id`).
  - Call `public.write_audit_log(...)` (`action = 'rider.commission_settled_manual'`, `entity_type = 'rider'`, `entity_id = p_rider_id`, before/after dues snapshot, reason = `trim(p_notes)`).
  - Return `{ "settlement": <row>, "rider": <updated dues summary> }`.

### 4.4 Public / Donor / Admin Donation Receipt RPC

`public.get_donation_receipt(p_donation_id uuid, p_razorpay_order_id text)`

- **Grants:** `anon`, `authenticated`, `service_role`.
- **Validation:** Reject null/blank `p_donation_id` or `p_razorpay_order_id` (`[VALIDATION_ERROR]`).
- **Lookup & Privacy:**
  - Look up `public.donations` where `id = p_donation_id AND razorpay_order_id = trim(p_razorpay_order_id) AND status = 'captured'`. If not found, raise `[NOT_FOUND] Donation receipt not found.`.
  - Mask `donor_pan` to `'XXXXX' || substring(donor_pan from 6 for 4) || 'X'` (null when `donor_pan IS NULL`).
  - Fetch `ngo_80g_registration_number` and `ngo_pan` from `service_settings` (`id = 1`).
  - Return safe receipt JSONB:
    ```json
    {
      "donation_id": "uuid",
      "receipt_number": "DF-80G-2026-000001",
      "receipt_issued_at": "timestamptz",
      "captured_at": "timestamptz",
      "amount_paise": 100000,
      "currency": "INR",
      "requires_80g": true,
      "donor_name": "string",
      "donor_pan_masked": "XXXXX1234X",
      "donor_address": "string | null",
      "ngo_80g_registration_number": "string | null",
      "ngo_pan": "string | null",
      "razorpay_order_id": "order_...",
      "razorpay_payment_id": "pay_..."
    }
    ```
  - Never expose raw `donor_pan`, `donor_email`, `donor_phone`, or `raw_payload` in this public RPC.

---

## 5. Edge Function Utilities & Endpoint Contracts

### 5.1 Reusable `_shared` Utilities

1. **`supabase/functions/_shared/env.ts` (Update):**
   - Add `isRazorpayMockModeEnabled(): boolean` — returns `true` **ONLY** when `getAppEnv() === 'local'` AND `Deno.env.get('RAZORPAY_MOCK_MODE') === 'true'`; always returns `false` in `staging` and `production`.
2. **`supabase/functions/_shared/idempotency.ts`:**
   - `requireIdempotencyKey(req: Request): string` — reads `Idempotency-Key` header (8..128 chars, trimmed); throws `AppError('VALIDATION_ERROR', 'Idempotency-Key header is required.')` if absent/invalid.
   - `computeRequestHash(payload: unknown): Promise<string>` — deterministic canonical JSON (sorted keys) SHA-256 hex digest.
   - `withIdempotency<T>(serviceClient, { actorId: string | null, scope: string, key: string, payload: unknown, execute: () => Promise<{ status: number; data: T }> })`:
     - Looks up existing non-expired row in `public.idempotency_keys` matching `(actor_id, scope, idempotency_key)` (using `actor_id IS NULL` when `actorId === null`).
     - If found and `request_hash !== currentHash` -> throws `AppError('IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used with a different request payload.')`.
     - If found and `request_hash === currentHash` -> returns `{ replayed: true, status: row.response_status, data: row.response_body }`.
     - Otherwise runs `execute()`, stores `(actor_id, scope, idempotency_key, request_hash, response_status, response_body, expires_at = now() + 24h)` (handling concurrent race `23505` cleanly by re-reading and verifying hash), and returns `{ replayed: false, status, data }`.
3. **`supabase/functions/_shared/razorpay.ts`:**
   - `verifyRazorpayWebhookSignature(rawBody: string, signatureHeader: string | null, webhookSecret: string): Promise<boolean>`:
     - Uses Web Crypto `crypto.subtle.importKey` + `sign('HMAC', SHA-256)` to compute hex digest and compares against `signatureHeader` using constant-time byte-by-byte XOR comparison (never `===` on raw strings).
   - `createRazorpayOrder(params: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<{ id: string; amount: number; currency: string; status: string; receipt: string }>`:
     - If `isRazorpayMockModeEnabled()`, returns deterministic mock order (`id: 'order_mock_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14)`, `status: 'created'`).
     - Otherwise calls `POST https://api.razorpay.com/v1/orders` with Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`), mapping non-2xx responses to `AppError('EXTERNAL_PROVIDER_ERROR', ...)`.
   - `fetchRazorpayOrderWithPayments(orderId: string)`:
     - Fetches `GET /v1/orders/{orderId}` and `GET /v1/orders/{orderId}/payments` from Razorpay API (or returns mock paid/created status in `RAZORPAY_MOCK_MODE` when order starts with `order_mock_`, honoring an optional `mock_status` test override only in `local` mock mode).

### 5.2 Edge Function: `POST /functions/v1/create-ride-payment-order`

- `supabase/config.toml`: `[functions.create-ride-payment-order] verify_jwt = false` (enforces JWT in handler via `requireAuthenticatedUser(req)`).
- Pipeline:
  1. `requireAuthenticatedUser(req)` + `requireIdempotencyKey(req)` + Zod validate `{ booking_id }`.
  2. Wrap in `withIdempotency` (`scope: 'create_ride_payment_order'`, `actorId: user.id`).
  3. Verify active account (`profiles.account_status === 'active'`, else `403 ACCOUNT_SUSPENDED`).
  4. Fetch `bookings` by `booking_id`: must exist (`404 NOT_FOUND`), `booking.user_id === user.id` (`403 FORBIDDEN`), `booking.payment_method === 'online'` (`400 VALIDATION_ERROR`), `booking.status` in `['accepted', 'arrived_at_pickup', 'in_progress', 'completed']` (`409 INVALID_STATE_TRANSITION`), `booking.ride_payment_status !== 'captured'` (`409 CONFLICT`), and `COALESCE(booking.agreed_fare_paise, booking.estimated_fare_paise) > 0` (`400 VALIDATION_ERROR`).
  5. Compute `grossAmountPaise`, `commissionAmountPaise = Math.round((grossAmountPaise * booking.commission_rate_bps_snapshot) / 10000)`, `riderNetAmountPaise = grossAmountPaise - commissionAmountPaise`.
  6. Call `createRazorpayOrder(...)` (`notes: { entity_type: 'ride_payment', booking_id, user_id: user.id }`).
  7. Insert `public.ride_payments` (`status: 'created'`) and set `bookings.ride_payment_status = 'created'` (when null or failed).
  8. Return HTTP `201` with `{ ride_payment_id, booking_id, razorpay_order_id, razorpay_key_id, amount_paise: grossAmountPaise, commission_amount_paise, rider_net_amount_paise, currency: 'INR' }`.

### 5.3 Edge Function: `POST /functions/v1/create-commission-settlement-order`

- `supabase/config.toml`: `[functions.create-commission-settlement-order] verify_jwt = false`.
- Pipeline:
  1. `requireAuthenticatedUser(req)` + `requireIdempotencyKey(req)`.
  2. Wrap in `withIdempotency` (`scope: 'create_commission_settlement_order'`, `actorId: user.id`, payload `{}`).
  3. Verify active account (`403 ACCOUNT_SUSPENDED`), rider exists (`404 NOT_FOUND`), and `rider.approval_status === 'approved'` (`403 RIDER_NOT_APPROVED`).
  4. Verify `rider.commission_due_paise > 0` (else `409 CONFLICT` — "No pending commission dues to settle.").
  5. Check for existing open `razorpay_online` settlement (`status IN ('created', 'authorized')`):
     - If one exists with `amount_paise === rider.commission_due_paise`, return it cleanly (HTTP `200`/`201`) without creating a duplicate Razorpay Order.
     - If one exists with a stale different `amount_paise` (and `status === 'created'`), mark that old row `status = 'failed'`, `failure_reason = 'superseded_by_updated_dues'` before creating the fresh order.
  6. Call `createRazorpayOrder(...)` for full `rider.commission_due_paise` (`notes: { entity_type: 'commission_settlement', rider_id: rider.id }`).
  7. Insert `public.rider_commission_settlements` (`settlement_method: 'razorpay_online'`, `status: 'created'`, `rides_covered_count: rider.unpaid_cash_rides_count`).
  8. Return HTTP `201` with `{ settlement_id, rider_id, razorpay_order_id, razorpay_key_id, amount_paise, rides_covered_count, currency: 'INR' }`.

### 5.4 Edge Function: `POST /functions/v1/create-donation-order`

- `supabase/config.toml`: `[functions.create-donation-order] verify_jwt = false`.
- Pipeline:
  1. `verifyTurnstileToken(req)` + IP rate limit (`10 / 900s`, env-overridable via `PUBLIC_FORM_RATE_LIMIT_MAX`).
  2. `requireIdempotencyKey(req)` + Zod validate `createDonationOrderSchema` (including Indian phone normalization, PAN uppercasing, and strict Section 80G required fields when `requires_80g = true`).
  3. Optional auth check: if `Authorization` header is present and valid, extract `user.id`; if absent, `actorId = null`.
  4. Wrap in `withIdempotency` (`scope: 'create_donation_order'`, `actorId`).
  5. Call `createRazorpayOrder(...)` (`notes: { entity_type: 'donation', requires_80g: String(requires_80g) }`).
  6. Insert `public.donations` (`user_id: actorId`, `status: 'created'`, sanitized fields, default `donor_name = 'Anonymous Well-Wisher'` if omitted when `requires_80g = false`).
  7. Return HTTP `201` with `{ donation_id, razorpay_order_id, razorpay_key_id, amount_paise, currency: 'INR', requires_80g }`.

### 5.5 Edge Function: `POST /functions/v1/razorpay-webhook`

- `supabase/config.toml`: `[functions.razorpay-webhook] verify_jwt = false`.
- Pipeline:
  1. Read raw request body via `const rawBody = await req.text()` BEFORE parsing JSON.
  2. Verify `X-Razorpay-Signature` via `verifyRazorpayWebhookSignature(rawBody, sig, getRequiredEnv('RAZORPAY_WEBHOOK_SECRET'))`; on mismatch throw `AppError('WEBHOOK_SIGNATURE_INVALID', 'Invalid Razorpay webhook signature.')` (`401`).
  3. Parse JSON payload; extract `eventType = payload.event` and deterministic `eventId = req.headers.get('x-razorpay-event-id') || <eventType>:<payment_id || order_id>`.
  4. Deduplicate in `public.webhook_events (provider = 'razorpay', event_id)`:
     - Attempt `INSERT` (`status = 'received'`).
     - If `23505` conflict and existing row has `status === 'processed'`, immediately return HTTP `200` with `{ received: true, duplicate: true, event_id }`.
  5. Resolve `orderId`, `paymentId`, `amountPaise`, and `failureReason` from `payload.payload.payment?.entity` / `payload.payload.order?.entity`.
  6. Authoritatively identify entity type by querying `ride_payments`, `rider_commission_settlements`, and `donations` by `razorpay_order_id` (never trusting untrusted notes alone):
     - For `payment.captured` or `order.paid`: invoke `settle_ride_payment_capture`, `settle_commission_payment_capture`, or `settle_donation_capture`.
     - For `payment.failed`: invoke `settle_ride_payment_failure`, `settle_commission_payment_failure`, or `settle_donation_failure`.
     - For unsupported/unrecognized events or unknown test order IDs: mark `webhook_events.status = 'processed'` with `ignored: true` and return `200` so Razorpay doesn't retry indefinitely.
  7. On success, update `webhook_events` (`status = 'processed'`, `processed_at = now()`) and return HTTP `200` with `{ received: true, duplicate: false, event_id, entity_type, outcome }`.
  8. On failure, update `webhook_events` (`status = 'failed'`, `error_message`) and propagate the error so Razorpay retries.

### 5.6 Edge Function: `POST /functions/v1/reconcile-razorpay-order`

- `supabase/config.toml`: `[functions.reconcile-razorpay-order] verify_jwt = false`.
- Pipeline:
  1. `requireAuthenticatedUser(req)` + Zod validate `{ entity_type, razorpay_order_id, mock_status? }`.
  2. Verify caller is active admin OR owns the target row (`ride_payments.user_id === user.id` / `rider_id === callerRiderId`, `rider_commission_settlements.rider_id === callerRiderId`, or `donations.user_id === user.id`); else `403 FORBIDDEN`.
  3. Fetch order & payment state from Razorpay (`fetchRazorpayOrderWithPayments`).
  4. If Razorpay reports captured/paid, invoke the corresponding `settle_*_capture` RPC; if failed, invoke `settle_*_failure` RPC.
  5. Return HTTP `200` with `{ entity_type, razorpay_order_id, reconciled: true, status, details }`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/payment.ts` and export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `createRidePaymentOrderSchema`
- `createCommissionSettlementOrderSchema`
- `createDonationOrderSchema` (enforcing `amount_paise` `100..100000000`, `requires_80g`, and `.superRefine()` verifying `donor_name >= 2 chars`, valid `panSchema`, `donor_address >= 5 chars`, and email-or-phone when `requires_80g === true`)
- `reconcileRazorpayOrderSchema`
- `adminRecordCommissionSettlementSchema`
- `getDonationReceiptSchema`
- `donationReceiptSchema`
- Export all inferred TypeScript types.

---

## 7. Security, Error Scenarios & Edge Cases

| Scenario                                                                                                                                        | Expected Behavior                                                                                                                                                                                                                    |
| :---------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `razorpay-webhook` called with missing or forged `X-Razorpay-Signature`                                                                         | `401 WEBHOOK_SIGNATURE_INVALID`; zero DB mutations                                                                                                                                                                                   |
| Same verified `razorpay-webhook` delivered twice (`payment.captured` retry)                                                                     | First returns `200 { duplicate: false }`; second returns `200 { duplicate: true }`; rider earnings/dues and receipt sequence are NOT mutated twice                                                                                   |
| Tampered webhook amount (`amount !== expected_amount_paise`)                                                                                    | Rejected (`VALIDATION_ERROR`); payment NOT captured                                                                                                                                                                                  |
| `payment.failed` arrives AFTER `payment.captured` (out-of-order webhook)                                                                        | Ignored safely; captured status preserved                                                                                                                                                                                            |
| Same `Idempotency-Key` reused with identical payload on `create-donation-order` (anonymous OR logged-in)                                        | Replays exact cached `201` order without creating a second Razorpay order or DB row                                                                                                                                                  |
| Same `Idempotency-Key` reused with a DIFFERENT payload                                                                                          | `409 IDEMPOTENCY_CONFLICT`                                                                                                                                                                                                           |
| Online ride payment captured via webhook                                                                                                        | `ride_payments.status = 'captured'`, `bookings.commission_settled = true`, `riders.online_earnings_payable_paise += rider_net_amount_paise`, `riders.unpaid_cash_rides_count` unchanged, `online_ride_commission` ledger row created |
| Blocked rider (`unpaid_cash_rides_count = 5`, `is_dues_blocked = true`) pays full commission via `create-commission-settlement-order` + webhook | `commission_due_paise = 0`, `unpaid_cash_rides_count = 0`, `is_dues_blocked = false`, `settlement_payment` ledger row created, rider can now call `set_rider_online_status(true)` and succeed!                                       |
| Admin records manual offline commission settlement (`admin_record_rider_commission_settlement`)                                                 | Partial payment reduces dues without unblocking; remaining payment clears dues, lifts block, writes `rider_commission_ledger` AND `audit_logs`                                                                                       |
| Donation with `requires_80g = true` missing PAN or address                                                                                      | `400 VALIDATION_ERROR`                                                                                                                                                                                                               |
| Donation with `requires_80g = true` valid PAN captured via webhook                                                                              | Generates `DF-80G-YYYY-NNNNNN`; `get_donation_receipt` returns masked PAN `XXXXX1234X` and NGO 80G details                                                                                                                           |
| Donation with `requires_80g = false` anonymous (no PAN/address) captured via webhook                                                            | Generates `DF-DON-YYYY-NNNNNN`; `get_donation_receipt` succeeds with `donor_pan_masked: null`                                                                                                                                        |
| `get_donation_receipt` called with mismatched `donation_id` + `razorpay_order_id` or uncaptured donation                                        | `404 NOT_FOUND`                                                                                                                                                                                                                      |
| `anon` or `authenticated` calls `settle_*_capture` RPC directly                                                                                 | Permission denied                                                                                                                                                                                                                    |
| `RAZORPAY_MOCK_MODE=true` when `APP_ENV=production` or `staging`                                                                                | `isRazorpayMockModeEnabled()` returns `false`                                                                                                                                                                                        |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–5 migrations cleanly with zero SQL errors and 100% RLS enabled.
2. `pnpm db:types` regenerates `database.types.ts` including all Phase 5 RPCs.
3. `@workspace/shared` exports `payment.ts` schemas/types and passes typecheck + unit tests.
4. `deno check` passes on all `supabase/functions/_shared/*.ts` and all 5 new Phase 5 Edge Functions.
5. Deno unit tests pass for `razorpay.ts` (HMAC verification, mock guard, fetch mocks) and `idempotency.ts`.
6. Integration test suite (`supabase/tests/integration/payments_and_donations.test.ts`) verifies every scenario in Section 7 end-to-end against live local Supabase + served Edge Functions.
7. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
