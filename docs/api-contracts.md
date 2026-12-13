# Dhairya Foundation — API Conventions & Contracts

> **Document Status:** Approved Baseline (Source of Truth — Revised per ADR-005 & ADR-006)  
> **Shared Contract Package:** `@workspace/shared` (`packages/shared`)  
> **Runtime Layers:** Supabase Edge Functions (Deno TS) + PostgreSQL RPCs + RLS-scoped PostgREST reads

---

## 1. Transport & Invocation Conventions

### 1.1 Base Patterns

- **Edge Functions:** `POST /functions/v1/<function-name>` (and `GET` only where explicitly read-only). Every Edge Function handles `OPTIONS` CORS preflight cleanly.
- **PostgreSQL RPCs:** Invoked directly via `supabase.rpc('<rpc_name>', params)` for purely transactional client calls, or wrapped by an Edge Function when external side effects (Razorpay, FCM, SMS, Turnstile, rate limiting) are required.
- **Direct PostgREST Reads:** Used only for RLS-protected reads (`profiles`, ride/commission/donation history, admin tables, `public_service_settings`).

### 1.2 Standard Request Headers

| Header                 | Required                                                                                                                                                                   | Purpose                                                                                              |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `Authorization`        | All authenticated endpoints                                                                                                                                                | `Bearer <supabase_jwt>`                                                                              |
| `Content-Type`         | All JSON requests                                                                                                                                                          | `application/json`                                                                                   |
| `X-Request-Id`         | Optional (server generates UUID if omitted)                                                                                                                                | End-to-end trace correlation                                                                         |
| `Idempotency-Key`      | Required on side-effecting mutations (`create-booking`, `create-ride-payment-order`, `create-commission-settlement-order`, `create-donation-order`, `request-fare-change`) | UUID v4 preventing duplicate execution on retries (24-hour TTL)                                      |
| `X-Turnstile-Token`    | Required on unauthenticated public form Edge Functions                                                                                                                     | Cloudflare Turnstile anti-bot token (bypassable ONLY when `APP_ENV=local` & `TURNSTILE_BYPASS=true`) |
| `X-Razorpay-Signature` | Required on `razorpay-webhook`                                                                                                                                             | HMAC-SHA256 hex digest of raw request body                                                           |

---

## 2. Standard Response Envelopes

### 2.1 Success Envelope

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "request_id": "7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11",
    "timestamp": "2026-12-12T14:55:00.000Z"
  }
}
```

Paginated list endpoints add `meta.pagination`: `{ "page": 1, "page_size": 20, "total": 142, "total_pages": 8 }`.

### 2.2 Error Envelope

```json
{
  "ok": false,
  "error": {
    "code": "COMMISSION_DUES_LIMIT_REACHED",
    "message": "You have reached the maximum unpaid cash rides limit. Please settle your pending commission dues to continue receiving rides.",
    "details": {},
    "request_id": "7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11"
  }
}
```

### 2.3 PostgreSQL RPC Error Convention

Raise deterministic domain exceptions with `ERRCODE = 'P0001'` and prefix `[<ERROR_CODE>] <Human readable message>`:

```sql
RAISE EXCEPTION '[COMMISSION_DUES_LIMIT_REACHED] Settle pending commission dues before going online.'
  USING ERRCODE = 'P0001';
```

---

## 3. Canonical Error Code Registry

Exported from `@workspace/shared` (`constants/error-codes.ts`) and mirrored identically in `supabase/functions/_shared/error-codes.ts` (enforced by automated parity test).

| Error Code                      | HTTP Status | Meaning                                                                                        |
| :------------------------------ | :---------- | :--------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`              | `400`       | Input failed Zod or schema validation (`details` holds field errors)                           |
| `INVALID_JSON`                  | `400`       | Malformed JSON request body                                                                    |
| `OUT_OF_SERVICE_AREA`           | `400`       | Pickup/destination or rider coordinates fall outside configured city boundary                  |
| `INVALID_STATE_TRANSITION`      | `409`       | Requested booking/payment/fare state transition is not permitted                               |
| `AUTH_REQUIRED`                 | `401`       | Missing, expired, or invalid JWT                                                               |
| `FORBIDDEN`                     | `403`       | Authenticated user lacks required role/ownership                                               |
| `ACCOUNT_SUSPENDED`             | `403`       | User/rider account is suspended or deactivated                                                 |
| `RIDER_NOT_APPROVED`            | `403`       | User attempted rider-only action without admin approval                                        |
| `COMMISSION_DUES_LIMIT_REACHED` | `403`       | Rider reached `max_unpaid_cash_rides` and must settle pending NGO commission dues before rides |
| `TURNSTILE_FAILED`              | `403`       | Public form anti-bot verification failed                                                       |
| `WEBHOOK_SIGNATURE_INVALID`     | `401`       | Razorpay HMAC signature verification failed                                                    |
| `NOT_FOUND`                     | `404`       | Target resource does not exist (or hidden by ownership)                                        |
| `CONFLICT`                      | `409`       | Generic uniqueness or state conflict                                                           |
| `ACTIVE_BOOKING_EXISTS`         | `409`       | User already has an active ambulance booking                                                   |
| `BOOKING_ALREADY_ASSIGNED`      | `409`       | Another rider already won the booking atomically                                               |
| `OFFER_EXPIRED`                 | `409`       | Booking offer expired before acceptance                                                        |
| `RIDER_ALREADY_BUSY`            | `409`       | Rider is currently assigned to another active ride                                             |
| `RIDER_LOCATION_STALE`          | `409`       | Rider GPS location is missing or older than configured staleness threshold                     |
| `IDEMPOTENCY_CONFLICT`          | `409`       | Same `Idempotency-Key` reused with a different request payload                                 |
| `RATE_LIMIT_EXCEEDED`           | `429`       | Caller exceeded allowed request window                                                         |
| `EXTERNAL_PROVIDER_ERROR`       | `502`       | Upstream Razorpay, FCM, or SMS provider error                                                  |
| `INTERNAL_ERROR`                | `500`       | Unexpected unhandled server error (never expose raw DB internals)                              |

---

## 4. Validation, Formatting & Pagination Standards

- **Validation Engine:** Zod schemas defined in `@workspace/shared`.
- **Pagination Defaults:** `page >= 1` (default `1`), `page_size` `1..100` (default `20`), `sort_by` allowlisted per endpoint, `sort_dir` `'asc' | 'desc'` (default `'desc'`).
- **Common Primitives (`@workspace/shared`):** `uuidSchema`, `e164PhoneSchema`, `normalizeIndianPhone()`, `coordinateSchema`, `paiseSchema`, `commissionRateBpsSchema` (`0..5000`), `panSchema`, `donationAmountPaiseSchema`, `bloodGroupSchema`.

---

## 5. Master API & RPC Contract Catalog (By Phase)

### Phase 1 — Backend Foundation & Health

| Type          | Name             | Auth   | Idempotent | Purpose                                                          |
| :------------ | :--------------- | :----- | :--------- | :--------------------------------------------------------------- |
| Edge Function | `health` (`GET`) | Public | Yes        | Verifies Edge Function runtime and PostgreSQL/PostGIS connection |

### Phase 3 — Auth & Profile Management

| Type      | Name                                                          | Auth          | Idempotent | Purpose                                                                                                                                                                                                  |
| :-------- | :------------------------------------------------------------ | :------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgREST | `profiles` (`GET` / `PATCH` safe cols)                        | Active User   | Yes        | View/update own `full_name`, `avatar_url`, `blood_alert_opt_in`                                                                                                                                          |
| RPC       | `get_my_session_context()`                                    | Authenticated | Yes        | Returns `profile`, `account_status`, `role`, and `rider` summary (`approval_status`, `is_online`, `unpaid_cash_rides_count`, `commission_due_paise`, `online_earnings_payable_paise`, `is_dues_blocked`) |
| RPC       | `admin_update_account_status(target_user_id, status, reason)` | Admin         | Yes        | Suspend, deactivate, or reactivate a user/rider, forcing rider offline on suspension (writes `audit_logs`)                                                                                               |

### Phase 4 — Rider Management

| Type          | Name                                                                               | Auth                            | Idempotent | Purpose                                                                                                                 |
| :------------ | :--------------------------------------------------------------------------------- | :------------------------------ | :--------- | :---------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `public-rider-application` (`POST`)                                                | Public + Turnstile + Rate Limit | Optional   | Submits unauthenticated rider application from public website                                                           |
| Edge Function | `rider-apply` (`POST`)                                                             | Active User                     | Yes        | Submits authenticated in-app rider application + creates pending `riders` record                                        |
| RPC           | `register_rider_document(document_type, storage_path, mime_type, file_size_bytes)` | Rider/Applicant                 | Yes        | Records metadata after uploading file to private `rider-documents` bucket                                               |
| RPC           | `update_my_rider_profile(...)`                                                     | Non-Suspended Rider             | Yes        | Updates safe vehicle/contact fields                                                                                     |
| RPC           | `get_rider_eligibility_status(rider_id?)`                                          | Rider / Admin                   | Yes        | Returns granular 6-check dispatch eligibility breakdown (including cash-ride commission dues status)                    |
| RPC           | `set_rider_online_status(is_online)`                                               | Approved Rider                  | Yes        | Toggles availability; enforces approved status + not dues-blocked (`COMMISSION_DUES_LIMIT_REACHED`) + fresh in-area GPS |
| RPC           | `admin_review_rider_application(application_id, decision, reason, linked_user_id)` | Admin                           | Yes        | Approves/rejects rider application, links/updates `riders` row, writes `audit_logs`                                     |
| RPC           | `admin_verify_rider_document(document_id, status, reason)`                         | Admin                           | Yes        | Verifies or rejects a specific KYC document (writes `audit_logs`)                                                       |
| RPC           | `admin_set_rider_status(rider_id, approval_status, reason)`                        | Admin                           | Yes        | Suspends or reactivates a rider, forces `is_online = false` on suspension (writes `audit_logs`)                         |

### Phase 5 — Online Ride Payments, Rider Commission Settlements & Public 80G Donations (Razorpay)

| Type          | Name                                                                      | Auth                                             | Idempotent                       | Purpose                                                                                                                                                                      |
| :------------ | :------------------------------------------------------------------------ | :----------------------------------------------- | :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `create-ride-payment-order` (`POST`)                                      | Booking User                                     | Required (`Idempotency-Key`)     | Creates Razorpay Order for an `'online'` booking's `agreed_fare_paise`, inserts `ride_payments` (`created`), returns `razorpay_order_id` & public key ID                     |
| Edge Function | `create-commission-settlement-order` (`POST`)                             | Approved Rider                                   | Required (`Idempotency-Key`)     | Creates Razorpay Order for rider's pending `commission_due_paise`, inserts `rider_commission_settlements` (`created`), returns `razorpay_order_id` & public key ID           |
| Edge Function | `create-donation-order` (`POST`)                                          | Public (or Active User) + Turnstile + Rate Limit | Required (`Idempotency-Key`)     | Validates preset/custom amount + optional 80G fields (`donor_pan`, `donor_address`, `donor_name`), creates Razorpay Order, inserts `donations` (`created`)                   |
| Edge Function | `razorpay-webhook` (`POST`)                                               | Razorpay HMAC Signature                          | Strictly Idempotent (`event_id`) | Unified webhook handler verifying HMAC signature, deduplicating in `webhook_events`, and atomically settling `ride_payments`, `rider_commission_settlements`, or `donations` |
| Edge Function | `reconcile-razorpay-order` (`POST`)                                       | Owner / Admin                                    | Yes                              | Server-side reconciliation against Razorpay Orders API if webhook delivery is delayed                                                                                        |
| RPC           | `admin_record_rider_commission_settlement(rider_id, amount_paise, notes)` | Admin                                            | Yes                              | Records offline/manual cash commission handover by rider, clears dues/block, appends ledger + `audit_logs`                                                                   |
| RPC           | `get_donation_receipt(donation_id, razorpay_order_id)`                    | Public / Donor / Admin                           | Yes                              | Returns safe public receipt fields (masked PAN `XXXXX1234X`, receipt number, amount, 80G registration details) when verified by matching IDs                                 |

### Phase 6 — Ambulance Booking, Per-KM Fare Estimation & Dispatch

| Type          | Name                                                                                | Auth                          | Idempotent                   | Purpose                                                                                                                                                                      |
| :------------ | :---------------------------------------------------------------------------------- | :---------------------------- | :--------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPC           | `estimate_ambulance_fare(pickup_lat, pickup_lng, destination_lat, destination_lng)` | Authenticated                 | Yes                          | Computes PostGIS distance × `road_distance_multiplier` and estimated fare from `service_settings.per_km_rate_paise` / `base_fare_paise` / `minimum_fare_paise`               |
| Edge Function | `create-booking` (`POST`)                                                           | Active User                   | Required (`Idempotency-Key`) | Validates coords/service area + `payment_method` (`cash`/`online`), calls `create_booking_and_dispatch_wave()`, dispatches FCM offers, returns booking + estimate + helpline |
| Edge Function | `respond-booking-offer` (`POST`)                                                    | Approved Rider                | Yes                          | Calls atomic `accept_booking_offer()` (re-checking dues cap) or `reject_booking_offer()`; notifies user via FCM                                                              |
| RPC           | `create_booking_and_dispatch_wave(...)`                                             | Active User (via EF)          | Yes                          | Validates bounds, snapshots per-km & commission rates, computes `estimated_fare_paise`, creates booking, finds nearest eligible PostGIS riders, inserts Wave 1 offers        |
| RPC           | `accept_booking_offer(offer_id)`                                                    | Approved Rider                | Yes                          | Atomic `FOR UPDATE` first-accept-wins; re-verifies rider eligibility & dues cap; marks sibling offers `superseded`                                                           |
| RPC           | `reject_booking_offer(offer_id, reason?)`                                           | Approved Rider                | Yes                          | Marks offer `rejected`; escalates wave if all wave offers rejected                                                                                                           |
| RPC           | `process_expired_booking_offers()`                                                  | System (`pg_cron`) / Service  | Yes                          | Expires timed-out offers, launches next wave or transitions to `no_rider_available`                                                                                          |
| Edge Function | `cancel-booking` (`POST`)                                                           | User / Assigned Rider / Admin | Yes                          | Calls `cancel_booking()` RPC with role-appropriate transition, notifies counterparty via FCM                                                                                 |
| Edge Function | `admin-assign-rider` (`POST`)                                                       | Admin                         | Yes                          | Calls `admin_assign_or_reassign_rider()` RPC (manual dispatch or reassignment), logs audit event, sends FCM                                                                  |

### Phase 7 — Live Location & Ride Lifecycle

| Type          | Name                                                                      | Auth                                  | Idempotent | Purpose                                                                                                                                                                                                                                       |
| :------------ | :------------------------------------------------------------------------ | :------------------------------------ | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPC           | `upsert_rider_location(lat, lng, heading?, speed_mps?, accuracy_meters?)` | Approved Rider                        | Yes        | Upserts single row in `rider_locations` with PostGIS point and `updated_at = now()`                                                                                                                                                           |
| Edge Function | `update-ride-status` (`POST`)                                             | Assigned Rider                        | Yes        | Calls `transition_ride_status(booking_id, next_status, rider_reported_fare_paise?)`; on cash-ride `completed`, atomically posts NGO commission to ledger, increments `unpaid_cash_rides_count`, and triggers `is_dues_blocked` if cap reached |
| RPC           | `get_active_ride_tracking(booking_id)`                                    | Booking User / Assigned Rider / Admin | Yes        | Returns booking status, estimated/agreed fare, safe rider details, and live `rider_locations` only while ride is active                                                                                                                       |

### Phase 8 — Fare Accountability, Feedback & Complaints

| Type          | Name                                                              | Auth           | Idempotent | Purpose                                                                                                                     |
| :------------ | :---------------------------------------------------------------- | :------------- | :--------- | :-------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `request-fare-change` (`POST`)                                    | Assigned Rider | Required   | Creates `pending` `fare_change_requests` row, sends FCM alert to user                                                       |
| Edge Function | `respond-fare-change` (`POST`)                                    | Booking User   | Yes        | Approves/rejects fare revision; on approval atomically updates `agreed_fare_paise` and recomputes `commission_amount_paise` |
| RPC           | `submit_user_fare_confirmation(booking_id, confirmed_fare_paise)` | Booking User   | Yes        | Records `user_confirmed_fare_paise`; auto-flags `fare_mismatch = true` & `fare_dispute_status = 'flagged'` on discrepancy   |
| RPC           | `submit_ride_feedback(booking_id, rating, comment?)`              | Booking User   | Yes        | Creates feedback on a `completed` booking                                                                                   |
| RPC           | `submit_complaint(booking_id?, category, description)`            | Active User    | Yes        | Creates complaint linked optionally to booking & rider                                                                      |
| RPC           | `admin_resolve_fare_dispute(booking_id, status, notes)`           | Admin          | Yes        | Updates dispute review status + writes `audit_logs`                                                                         |
| RPC           | `admin_update_complaint(complaint_id, status, resolution_notes)`  | Admin          | Yes        | Updates complaint resolution + writes `audit_logs`                                                                          |

### Phase 9 — Blood Donation, Emergency SMS + Push Broadcasts & Notifications

| Type          | Name                                                          | Auth                                             | Idempotent | Purpose                                                                                                                                                |
| :------------ | :------------------------------------------------------------ | :----------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `public-blood-donor-register` (`POST`)                        | Public + Turnstile + Rate Limit                  | Optional   | Registers blood donor from public website (or logged-in user)                                                                                          |
| Edge Function | `public-blood-request` (`POST`)                               | Public (or Active User) + Turnstile + Rate Limit | Optional   | Creates `blood_requests` row; when urgent/critical or needed within 24h (and `auto_broadcast_blood_requests = true`), broadcasts FCM push + SMS alerts |
| Edge Function | `admin-broadcast-blood-request` (`POST`)                      | Admin                                            | Yes        | Manually triggers/re-triggers emergency FCM + SMS broadcast for an open blood request (writes `audit_logs`)                                            |
| Edge Function | `public-contact-enquiry` (`POST`)                             | Public + Turnstile + Rate Limit                  | Optional   | Submits public NGO contact enquiry                                                                                                                     |
| RPC           | `admin_update_blood_request(request_id, status, admin_notes)` | Admin                                            | Yes        | Updates blood request status + writes `audit_logs`                                                                                                     |
| RPC           | `register_device_token(fcm_token, platform, device_id?)`      | Active User                                      | Yes        | Upserts FCM device token                                                                                                                               |
| RPC           | `deactivate_device_token(fcm_token)`                          | Active User                                      | Yes        | Marks token inactive on logout                                                                                                                         |
| Edge Function | `dispatch-notification` (Internal)                            | Service Role Only                                | Optional   | Dispatches FCM HTTP v1 push and/or SMS via `_shared/sms.ts`, recording `fcm_status` and `sms_status` on `notifications`                                |

### Phase 10 — Admin Analytics, Pricing/Commission Settings & Operations

| Type                      | Name                                                                                                                                                                                                  | Auth  | Idempotent | Purpose                                                                                                                                                                                       |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---- | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPC                       | `admin_get_dashboard_stats(from_date, to_date)`                                                                                                                                                       | Admin | Yes        | Returns daily bookings, completed/cancelled rides, active/blocked riders, online ride revenue, commission collected vs pending dues, public donations (80G vs non-80G), blood stats, disputes |
| RPC                       | `admin_update_service_settings(payload)`                                                                                                                                                              | Admin | Yes        | Updates `per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`, `commission_rate_bps`, `max_unpaid_cash_rides`, matching radius/timeouts, emergency phone, 80G details + `audit_logs`   |
| Edge Function / PostgREST | Paginated admin queries (`riders`, `bookings`, `ride_payments`, `rider_commission_settlements`, `rider_commission_ledger`, `donations`, `blood_donors`, `blood_requests`, `audit_logs`, `complaints`) | Admin | Yes        | Standardized pagination, date-range filtering, blood-group filtering, and allowlisted sorting                                                                                                 |

---

## 6. Security & Testing Contract Checklist

Every Edge Function and RPC introduced in Phases 1–10 MUST satisfy these invariants before its task can be marked complete:

1. Input validated strictly with Zod (Edge Functions) and SQL constraints/guards (RPCs).
2. Caller identity derived exclusively from verified Supabase JWT (`supabase.auth.getUser()`), never from client-passed `user_id` body fields.
3. Role, account status, rider approval, and cash-ride dues cap checked server-side on every privileged request.
4. No secret values (`SUPABASE_SERVICE_ROLE_KEY`, Razorpay keys, FCM private key, SMS keys) logged or serialized in responses.
5. Automated tests cover both happy path AND negative authorization, accounting, and concurrency cases.
