# Phase 7 Specification — Live Location Tracking, Ride Lifecycle & Cash-Ride Commission Accrual

> **Historical baseline · Phase 07.** Replace immediate acceptance tracking with scheduled pickup and actual journey access in 18. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 07 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b, Phase 4, Phase 5, Phase 6 Complete; `docs/architecture.md` (§5.3, §5.4, §5.5), `docs/database-design.md` (§3.3, §3.4, §3.5, §4.2, §6), `docs/api-contracts.md` (§5 Phase 7), `docs/decisions/003`, `docs/decisions/006`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete live tracking, ride execution lifecycle, and automatic cash-ride commission accounting pipeline:

1. **Single-Row Live Rider Location Upsert (`upsert_rider_location`):** Approved riders push GPS updates into their single `public.rider_locations` row (synced to PostGIS `geography(Point, 4326)`), receiving back their current `within_service_area` status and adaptive ping interval (`idle_location_interval_seconds` vs `active_ride_location_interval_seconds`).
2. **Privacy-Scoped Active Ride Tracking (`get_active_ride_tracking`):** Passengers, assigned riders, and admins fetch live booking status, safe assigned rider summary, and live GPS coordinates—strictly returning `rider_location = null` outside active ride states (`accepted`, `arrived_at_pickup`, `in_progress`).
3. **Strict Ride Lifecycle Transitions & Cash-Ride Commission Accrual (`update-ride-status` + `transition_ride_status`):** Enforces sequential transitions (`accepted -> arrived_at_pickup -> in_progress -> completed`) strictly for the assigned rider, records `rider_reported_fare_paise`, auto-flags discrepancies against `agreed_fare_paise`, and—upon **cash ride completion**—atomically computes NGO commission (`commission_rate_bps_snapshot`), appends an immutable `rider_commission_ledger` entry, increments `unpaid_cash_rides_count` & `commission_due_paise`, and automatically sets `is_dues_blocked = true` + `is_online = false` when `max_unpaid_cash_rides` is reached.
4. **Paginated Ride History (`get_my_ride_history`):** Provides clean, role-scoped (`user` / `rider`) paginated booking history with status filtering and zero sensitive data leakage.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–6 migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **Single-Row Location Rule (ADR-003):** `upsert_rider_location` MUST upsert strictly one row per rider in `public.rider_locations` (`rider_id` PK). Never create an append-only GPS breadcrumb history table.
4. **Canonical Error Codes Only:** Use strictly the 22 canonical error codes in `@workspace/shared` and `supabase/functions/_shared/error-codes.ts`.
5. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.

---

## 3. Scope

### 3.1 In Scope

1. **Location Tracking & Ride History RPCs (Forward Migration 1):**
   - `public.upsert_rider_location(p_lat, p_lng, p_heading, p_speed_mps, p_accuracy_meters)`
   - `public.get_active_ride_tracking(p_booking_id)`
   - `public.get_my_ride_history(p_mode, p_status, p_page, p_page_size)`
2. **Ride Status Lifecycle & Cash Commission RPC (Forward Migration 2):**
   - `public.transition_ride_status(p_booking_id, p_next_status, p_rider_reported_fare_paise)`
3. **Edge Function:**
   - `POST /functions/v1/update-ride-status` (Auth + Zod validation + RPC + structured ride/dues event logging)
4. **`@workspace/shared` Ride Schemas:**
   - `packages/shared/src/schemas/ride.ts` exporting all Phase 7 Zod schemas and inferred TypeScript types.
5. **Automated Unit & Integration Tests:**
   - Shared schema unit tests (`ride-schemas.test.ts`).
   - Full live integration test suite (`supabase/tests/integration/live_location_and_ride_lifecycle.test.ts`), including an end-to-end **cash ride completion -> auto-block at cap -> Phase 5 Razorpay commission settlement -> unblock** verification.

### 3.2 Explicit Out of Scope

- Mid-ride fare change requests (`request-fare-change`, `respond-fare-change`), user final fare confirmation (`submit_user_fare_confirmation`), ride ratings, and complaints (**Phase 8**).
- Sending FCM push notifications to the passenger on `arrived_at_pickup` / `in_progress` / `completed` or to the rider when `is_dues_blocked` triggers (**Phase 9**; Phase 7 Edge Function emits structured logs ready for Phase 9 notification hooks).
- Mobile background foreground-service permissions in Expo (**Frontend — frozen during backend phases**).

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;`, revoke `EXECUTE` from `PUBLIC` and `anon`, and raise deterministic `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 `public.upsert_rider_location(p_lat double precision, p_lng double precision, p_heading real DEFAULT NULL, p_speed_mps real DEFAULT NULL, p_accuracy_meters real DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`.
  - `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Resolve caller's `v_rider_id := public.auth_current_rider_id()`; verify `riders.approval_status = 'approved'`, else raise `[RIDER_NOT_APPROVED]`.
  - Validate coordinates (`p_lat BETWEEN -90 AND 90`, `p_lng BETWEEN -180 AND 180`), `p_heading` null or `0..360`, `p_speed_mps` null or `>= 0`, `p_accuracy_meters` null or `>= 0` (`[VALIDATION_ERROR]`).
- **Behavior:**
  - Executes single-row `INSERT INTO public.rider_locations (rider_id, latitude, longitude, heading, speed_mps, accuracy_meters, updated_at) VALUES (...) ON CONFLICT (rider_id) DO UPDATE SET latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, heading = EXCLUDED.heading, speed_mps = EXCLUDED.speed_mps, accuracy_meters = EXCLUDED.accuracy_meters, updated_at = now()` (existing Phase 2 trigger synchronizes `location` PostGIS geography).
  - Checks whether caller currently has an active booking (`assigned_rider_id = v_rider_id AND status IN ('accepted', 'arrived_at_pickup', 'in_progress')`).
  - Evaluates `public.is_point_in_service_area(p_lat, p_lng)` and reads `service_settings` (`id = 1`).
  - Returns JSONB:
    ```json
    {
      "rider_id": "uuid",
      "latitude": 24.8333,
      "longitude": 92.7789,
      "heading": 90,
      "speed_mps": 8.5,
      "accuracy_meters": 10,
      "updated_at": "timestamptz",
      "has_active_ride": true,
      "within_service_area": true,
      "recommended_interval_seconds": 10,
      "stale_after_seconds": 60
    }
    ```

### 4.2 `public.get_active_ride_tracking(p_booking_id uuid)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL` and not `service_role`.
  - `[VALIDATION_ERROR]` if `p_booking_id IS NULL`.
  - Fetch `public.bookings` row (`[NOT_FOUND]` if absent).
  - Caller MUST be one of:
    1. `service_role` or active admin (`public.auth_is_admin()`), OR
    2. `booking.user_id = auth.uid()` (must be active account, else `[ACCOUNT_SUSPENDED]`), OR
    3. `booking.assigned_rider_id IS NOT NULL AND booking.assigned_rider_id = public.auth_current_rider_id()` (must be active account, else `[ACCOUNT_SUSPENDED]`).
    - Otherwise raise `[FORBIDDEN]`.
- **Location Privacy & Data Minimization Rules:**
  - `v_tracking_active := (booking.assigned_rider_id IS NOT NULL AND booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress'))`.
  - If `v_tracking_active = true` and a `rider_locations` row exists for `booking.assigned_rider_id`:
    - Return `rider_location: { latitude, longitude, heading, speed_mps, accuracy_meters, updated_at, is_stale: (updated_at < now() - make_interval(secs => settings.location_stale_seconds)) }`.
  - Otherwise (`requested`, `offering`, `no_rider_available`, `completed`, `cancelled_*`, `expired`):
    - Return `rider_location: null`.
  - When `booking.assigned_rider_id IS NOT NULL`, return safe `assigned_rider` summary ONLY: `{ rider_id, full_name, phone, avatar_url, vehicle_number, vehicle_type, vehicle_model }` — NEVER expose `driving_license_number`, KYC documents, `commission_due_paise`, `unpaid_cash_rides_count`, or `online_earnings_payable_paise`.
- **Return JSONB:**
  ```json
  {
    "booking": {
      "id": "uuid",
      "booking_code": "DF-20261213-A1B2C3",
      "status": "in_progress",
      "payment_method": "cash",
      "ride_payment_status": null,
      "pickup_lat": 24.8333,
      "pickup_lng": 92.7789,
      "pickup_address": "...",
      "pickup_landmark": null,
      "destination_lat": 24.85,
      "destination_lng": 92.79,
      "destination_address": "...",
      "estimated_distance_meters": 2100,
      "estimated_fare_paise": 2100,
      "agreed_fare_paise": 2100,
      "rider_reported_fare_paise": null,
      "user_confirmed_fare_paise": null,
      "fare_mismatch": false,
      "accepted_at": "timestamptz",
      "arrived_at": "timestamptz",
      "started_at": "timestamptz",
      "completed_at": null,
      "cancelled_at": null,
      "created_at": "timestamptz"
    },
    "tracking_active": true,
    "assigned_rider": {
      "rider_id": "uuid",
      "full_name": "string",
      "phone": "+91...",
      "avatar_url": null,
      "vehicle_number": "AS11AB1234",
      "vehicle_type": "basic_life_support",
      "vehicle_model": "Force Traveller"
    },
    "rider_location": {
      "latitude": 24.834,
      "longitude": 92.779,
      "heading": 45,
      "speed_mps": 6.2,
      "accuracy_meters": 8,
      "updated_at": "timestamptz",
      "is_stale": false
    },
    "emergency_phone": "+910000000000"
  }
  ```

### 4.3 `public.get_my_ride_history(p_mode text DEFAULT 'user', p_status public.booking_status DEFAULT NULL, p_page integer DEFAULT 1, p_page_size integer DEFAULT 20)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`. (Allowed for suspended/deactivated users so they can still inspect past ride records.)
  - Validate `p_mode IN ('user', 'rider')`, `p_page >= 1`, `p_page_size BETWEEN 1 AND 100` (`[VALIDATION_ERROR]`).
  - If `p_mode = 'rider'`, resolve `v_rider_id := public.auth_current_rider_id()`; if null raise `[NOT_FOUND] Rider profile not found.`.
- **Behavior:**
  - Queries `public.bookings` filtered by `user_id = auth.uid()` (for `'user'`) or `assigned_rider_id = v_rider_id` (for `'rider'`), plus optional `status = p_status`, ordered by `created_at DESC, id DESC`, with `LIMIT p_page_size OFFSET (p_page - 1) * p_page_size`.
  - Computes total count and `total_pages := CASE WHEN total = 0 THEN 0 ELSE ceil(total::numeric / p_page_size)::integer END`.
  - Joins safe counterparty summary (for `user` mode: assigned rider name/vehicle; for `rider` mode: passenger name/patient name). Never includes `rider_locations`.
  - Returns `{ "items": [...], "pagination": { "page": p_page, "page_size": p_page_size, "total": v_total, "total_pages": v_total_pages } }`.

### 4.4 `public.transition_ride_status(p_booking_id uuid, p_next_status public.booking_status, p_rider_reported_fare_paise integer DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Deterministic Lock Order:**
  1. `[AUTH_REQUIRED]` if `auth.uid() IS NULL`.
  2. `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  3. Resolve `v_caller_rider_id := public.auth_current_rider_id()`; if null raise `[RIDER_NOT_APPROVED]`.
  4. Validate `p_booking_id IS NOT NULL` and `p_next_status IN ('arrived_at_pickup', 'in_progress', 'completed')` (`[VALIDATION_ERROR]`).
  5. **Acquire locks in strict global order:**
     - `SELECT * FROM public.bookings WHERE id = p_booking_id FOR UPDATE` (`[NOT_FOUND]` if absent)
     - `SELECT * FROM public.riders WHERE id = v_caller_rider_id FOR UPDATE`
  6. Verify `booking.assigned_rider_id = v_caller_rider_id` (else `[FORBIDDEN] Only the assigned rider can update ride status.`).
  7. Verify strict sequential step (else `[INVALID_STATE_TRANSITION]`):
     - `accepted` -> `arrived_at_pickup`
     - `arrived_at_pickup` -> `in_progress`
     - `in_progress` -> `completed`
- **Intermediate Transitions (`arrived_at_pickup`, `in_progress`):**
  - If `p_rider_reported_fare_paise IS NOT NULL`, raise `[VALIDATION_ERROR] Reported fare can only be submitted when completing a ride.`.
  - Update `public.bookings SET status = p_next_status WHERE id = p_booking_id` (existing Phase 2 trigger stamps `arrived_at` / `started_at`).
  - Insert `public.booking_events` (`event_type = 'status_changed'`, `from_status`, `to_status = p_next_status`, `actor_id = auth.uid()`, `actor_role = 'rider'`).
  - Return `{ "booking": <updated row>, "commission_posted": null }`.
- **Completion Transition (`in_progress -> completed`):**
  - Validate fare input:
    - If `p_rider_reported_fare_paise IS NOT NULL AND p_rider_reported_fare_paise < 0` -> `[VALIDATION_ERROR]`.
    - If `booking.payment_method = 'cash' AND p_rider_reported_fare_paise IS NULL` -> `[VALIDATION_ERROR] Rider reported fare is required to complete a cash ride.`.
    - `v_reported_fare := COALESCE(p_rider_reported_fare_paise, booking.agreed_fare_paise, booking.estimated_fare_paise)`.
  - Check immediate discrepancy against agreed fare:
    - `v_fare_mismatch := (booking.agreed_fare_paise IS NOT NULL AND v_reported_fare IS NOT NULL AND v_reported_fare <> booking.agreed_fare_paise)`.
  - Calculate NGO commission using snapshotted basis points:
    - `v_commission_base := COALESCE(booking.agreed_fare_paise, v_reported_fare, booking.estimated_fare_paise, 0)`.
    - `v_commission_paise := round((v_commission_base::numeric * booking.commission_rate_bps_snapshot) / 10000.0)::integer`.
  - Update `public.bookings`:
    - `status = 'completed'` (trigger stamps `completed_at = now()`)
    - `rider_reported_fare_paise = v_reported_fare`
    - `commission_amount_paise = CASE WHEN booking.payment_method = 'online' AND booking.ride_payment_status = 'captured' THEN booking.commission_amount_paise ELSE v_commission_paise END`
    - `commission_settled = CASE WHEN booking.payment_method = 'cash' AND v_commission_paise = 0 THEN true ELSE booking.commission_settled END`
    - `fare_mismatch = CASE WHEN v_fare_mismatch THEN true ELSE booking.fare_mismatch END`
    - `fare_dispute_status = CASE WHEN v_fare_mismatch AND booking.fare_dispute_status = 'none' THEN 'flagged' ELSE booking.fare_dispute_status END`
  - **Cash-Ride Commission Posting & Auto-Block (`booking.payment_method = 'cash'`):**
    - Read `settings.max_unpaid_cash_rides` from `public.service_settings` (`id = 1`).
    - If `v_commission_paise > 0`:
      - `v_new_unpaid_rides := rider.unpaid_cash_rides_count + 1`
      - `v_new_due_paise := rider.commission_due_paise + v_commission_paise`
      - `v_now_blocked := (v_new_unpaid_rides >= settings.max_unpaid_cash_rides AND v_new_due_paise > 0)`
      - Set `app.bypass_column_guard = 'on'` locally.
      - Update `public.riders`:
        - `unpaid_cash_rides_count = v_new_unpaid_rides`
        - `commission_due_paise = v_new_due_paise`
        - `is_dues_blocked = v_now_blocked`
        - `is_online = CASE WHEN v_now_blocked THEN false ELSE rider.is_online END`
      - Insert immutable `public.rider_commission_ledger` row:
        - `rider_id = v_caller_rider_id`
        - `booking_id = p_booking_id`
        - `entry_type = 'cash_ride_commission'`
        - `commission_delta_paise = v_commission_paise`
        - `rider_net_earnings_delta_paise = 0`
        - `unpaid_cash_rides_delta = 1`
        - `commission_due_after_paise = v_new_due_paise`
        - `unpaid_cash_rides_after = v_new_unpaid_rides`
        - `notes = 'Cash ride NGO commission accrued on completion'`
        - `created_by = auth.uid()`
    - Else (`v_commission_paise = 0`): keep rider dues counters unchanged.
  - **Online-Ride Completion (`booking.payment_method = 'online'`):**
    - Do **NOT** increment `unpaid_cash_rides_count` or `commission_due_paise` (online ride commission is handled at capture in `settle_ride_payment_capture`).
  - Insert `public.booking_events` (`event_type = 'status_changed'`, `from_status = 'in_progress'`, `to_status = 'completed'`, `actor_id = auth.uid()`, `actor_role = 'rider'`, `metadata` containing `rider_reported_fare_paise`, `commission_amount_paise`, `fare_mismatch`, `rider_dues_blocked`).
  - If `v_fare_mismatch`, also insert `public.booking_events` (`event_type = 'fare_mismatch_flagged'`, `actor_role = 'system'`, `metadata = { agreed_fare_paise, rider_reported_fare_paise }`).
  - Return JSONB:
    ```json
    {
      "booking": <updated booking row>,
      "commission_posted": {
        "payment_method": "cash",
        "commission_amount_paise": 200,
        "unpaid_cash_rides_count": 5,
        "max_unpaid_cash_rides": 5,
        "commission_due_paise": 1000,
        "is_dues_blocked": true
      }
    }
    ```

---

## 5. Edge Function Contract

### `POST /functions/v1/update-ride-status`

- `supabase/config.toml`: `[functions.update-ride-status] verify_jwt = false` (enforces JWT inside handler via `requireAuthenticatedUser(req)` for canonical `401 AUTH_REQUIRED`).
- Pipeline:
  1. `createEdgeHandler({ methods: ['POST'] })`
  2. `requireAuthenticatedUser(req)` + Zod validate `updateRideStatusSchema`.
  3. Invoke `userClient.rpc('transition_ride_status', { p_booking_id, p_next_status, p_rider_reported_fare_paise })`.
  4. Emit structured log (`ride.status_updated`, plus `rider.dues_blocked_after_cash_ride` if `commission_posted?.is_dues_blocked === true`) ready for Phase 9 FCM wiring.
  5. Return HTTP `200` via `jsonSuccess(req, data, { requestId })`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/ride.ts` and re-export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `RIDE_TRANSITION_STATUSES = ['arrived_at_pickup', 'in_progress', 'completed'] as const`
- `upsertRiderLocationSchema`
- `updateRideStatusSchema` (enforcing `rider_reported_fare_paise` only valid when `next_status === 'completed'` via `.superRefine()`)
- `getActiveRideTrackingSchema`
- `getMyRideHistorySchema`
- Export all inferred TypeScript types.

---

## 7. Security, Privacy & Accounting Verification Matrix

| Scenario                                                                                                                   | Expected Behavior                                                                                                                                                                                                                                                                |
| :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approved rider calls `upsert_rider_location` 3 times                                                                       | Strictly 1 row exists in `rider_locations` for that rider; `location` PostGIS point updates; returns `idle` interval when idle and `active_ride` interval during an active ride                                                                                                  |
| Unapproved user calls `upsert_rider_location`                                                                              | `403 RIDER_NOT_APPROVED`                                                                                                                                                                                                                                                         |
| Out-of-range latitude (`95`) or negative speed (`-1`)                                                                      | `400 VALIDATION_ERROR`                                                                                                                                                                                                                                                           |
| Unrelated `userB` calls `get_active_ride_tracking(bookingId)`                                                              | `403 FORBIDDEN`                                                                                                                                                                                                                                                                  |
| `userA` calls `get_active_ride_tracking` while booking is `offering` (before accept)                                       | `tracking_active: false`, `rider_location: null`                                                                                                                                                                                                                                 |
| `userA` calls `get_active_ride_tracking` while `accepted`, `arrived_at_pickup`, or `in_progress`                           | `tracking_active: true`, live `rider_location` returned, safe `assigned_rider` details returned (no license/KYC/dues fields)                                                                                                                                                     |
| `userA` calls `get_active_ride_tracking` AND queries `rider_locations` directly via PostgREST right after `completed`      | `tracking_active: false`, `rider_location: null`, and direct PostgREST `SELECT` on `rider_locations` returns `0` rows                                                                                                                                                            |
| Non-assigned rider or passenger calls `POST /functions/v1/update-ride-status`                                              | `403 FORBIDDEN`                                                                                                                                                                                                                                                                  |
| Assigned rider attempts `accepted -> in_progress` or `accepted -> completed` or `completed -> in_progress`                 | `409 INVALID_STATE_TRANSITION`                                                                                                                                                                                                                                                   |
| Assigned rider completes a `cash` ride without `rider_reported_fare_paise`                                                 | `400 VALIDATION_ERROR`                                                                                                                                                                                                                                                           |
| Assigned rider completes 5th unpaid cash ride (when `max_unpaid_cash_rides = 5`, `commission_rate_bps = 200`, fare = ₹100) | `commission_amount_paise = 200`, `unpaid_cash_rides_count = 5`, `commission_due_paise` increases by `200`, `is_dues_blocked = true`, `is_online = false`, `cash_ride_commission` ledger row appended, `set_rider_online_status(true)` fails with `COMMISSION_DUES_LIMIT_REACHED` |
| Blocked rider subsequently settles dues via Phase 5 `create-commission-settlement-order` + signed `razorpay-webhook`       | `is_dues_blocked = false`, `unpaid_cash_rides_count = 0`, `commission_due_paise = 0`, rider can immediately call `set_rider_online_status(true)` and become dispatch-eligible again                                                                                              |
| Assigned rider completes an `online` ride (`payment_method = 'online'`)                                                    | `unpaid_cash_rides_count` and `commission_due_paise` do NOT increase; `is_dues_blocked` stays `false`                                                                                                                                                                            |
| Assigned rider completes a cash ride reporting ₹150 (`15000`) when `agreed_fare_paise` was ₹100 (`10000`)                  | `fare_mismatch = true`, `fare_dispute_status = 'flagged'`, and `fare_mismatch_flagged` event recorded                                                                                                                                                                            |
| `get_my_ride_history` called in `'user'` and `'rider'` modes with pagination & status filter                               | Returns accurately scoped, paginated results with zero cross-user leakage                                                                                                                                                                                                        |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–7 migrations cleanly with zero SQL errors and 100% RLS enabled.
2. `pnpm db:types` regenerates `packages/shared/src/types/database.types.ts` including all Phase 7 RPC signatures.
3. `@workspace/shared` exports `ride.ts` schemas/types and passes typecheck + unit tests.
4. `deno check` passes on `supabase/functions/update-ride-status/index.ts`.
5. Integration test suite (`supabase/tests/integration/live_location_and_ride_lifecycle.test.ts`) verifies every scenario in Section 7 against live local Supabase + served Edge Functions.
6. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
