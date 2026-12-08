# Dhairya Foundation — API Conventions & Contracts

> **Document Status:** Approved Baseline (Source of Truth)  
> **Shared Contract Package:** `@workspace/shared` (`packages/shared`)  
> **Runtime Layers:** Supabase Edge Functions (Deno TS) + PostgreSQL RPCs + RLS-scoped PostgREST reads

---

## 1. Transport & Invocation Conventions

### 1.1 Base Patterns

- **Edge Functions:** `POST /functions/v1/<function-name>` (and `GET` only where explicitly read-only). Every Edge Function MUST handle `OPTIONS` CORS preflight cleanly for allowed web origins.
- **PostgreSQL RPCs:** Invoked either directly via `supabase.rpc('<rpc_name>', params)` for purely transactional client calls, or wrapped by an Edge Function when external side effects (FCM push, Razorpay API, Turnstile, rate limiting) are required.
- **Direct PostgREST Reads:** Used only for RLS-protected reads (own profile, own ride history, admin paginated tables). Never used for multi-table state changes or unauthenticated form writes.

### 1.2 Standard Request Headers

| Header                 | Required                                                                                                          | Purpose                                                                                              |
| :--------------------- | :---------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `Authorization`        | All authenticated endpoints                                                                                       | `Bearer <supabase_jwt>`                                                                              |
| `Content-Type`         | All JSON requests                                                                                                 | `application/json`                                                                                   |
| `X-Request-Id`         | Optional (server generates UUID if omitted)                                                                       | End-to-end trace correlation in logs and error responses                                             |
| `Idempotency-Key`      | Strongly recommended on side-effecting mutations (`create-booking`, `create-subscription`, `request-fare-change`) | UUID v4 preventing duplicate execution on mobile network retries (24-hour TTL)                       |
| `X-Turnstile-Token`    | Required on all unauthenticated public form Edge Functions                                                        | Cloudflare Turnstile anti-bot token (bypassable ONLY when `TURNSTILE_BYPASS=true` in local/test env) |
| `X-Razorpay-Signature` | Required on `razorpay-webhook`                                                                                    | HMAC-SHA256 hex digest of raw request body                                                           |

---

## 2. Standard Response Envelopes

Every Supabase Edge Function MUST return strictly one of these two JSON structures with an accurate HTTP status code. Never return raw unhandled stack traces or ad-hoc shapes.

### 2.1 Success Envelope

```json
{
  "ok": true,
  "data": {},
  "meta": {
    "request_id": "7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11",
    "timestamp": "2026-12-03T14:55:00.000Z"
  }
}
```

For paginated list endpoints, `meta` includes pagination fields:

```json
{
  "ok": true,
  "data": [],
  "meta": {
    "request_id": "7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11",
    "timestamp": "2026-12-03T14:55:00.000Z",
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total": 142,
      "total_pages": 8
    }
  }
}
```

### 2.2 Error Envelope

```json
{
  "ok": false,
  "error": {
    "code": "BOOKING_ALREADY_ASSIGNED",
    "message": "This booking has already been accepted by another rider.",
    "details": {},
    "request_id": "7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11"
  }
}
```

### 2.3 PostgreSQL RPC Error Convention

When a PostgreSQL RPC enforces a business rule failure, it MUST raise a deterministic domain exception with `ERRCODE = 'P0001'` and a structured message prefix `[<ERROR_CODE>] <Human readable message>`, for example:

```sql
RAISE EXCEPTION '[BOOKING_ALREADY_ASSIGNED] This booking has already been assigned to another rider.'
  USING ERRCODE = 'P0001';
```

The Edge Function `_shared/errors.ts` utility parses the `[<ERROR_CODE>]` prefix and maps it deterministically to the canonical HTTP status code and Error Envelope in Section 3.

---

## 3. Canonical Error Code Registry

Shared constants for all codes below MUST be exported from `@workspace/shared` (`constants/error-codes.ts` or equivalent).

| Error Code                  | HTTP Status | Meaning                                                                    |
| :-------------------------- | :---------- | :------------------------------------------------------------------------- |
| `VALIDATION_ERROR`          | `400`       | Input failed Zod or schema validation (`details` holds field errors)       |
| `INVALID_JSON`              | `400`       | Malformed JSON request body                                                |
| `OUT_OF_SERVICE_AREA`       | `400`       | Pickup/destination coordinates fall outside configured city boundary       |
| `INVALID_STATE_TRANSITION`  | `409`       | Requested booking/subscription/fare state transition is not permitted      |
| `AUTH_REQUIRED`             | `401`       | Missing, expired, or invalid JWT                                           |
| `FORBIDDEN`                 | `403`       | Authenticated user lacks required role/ownership                           |
| `ACCOUNT_SUSPENDED`         | `403`       | User/rider account is suspended or deactivated                             |
| `RIDER_NOT_APPROVED`        | `403`       | User attempted rider-only action without admin approval                    |
| `SUBSCRIPTION_REQUIRED`     | `403`       | Rider lacks an active, unexpired NGO subscription                          |
| `TURNSTILE_FAILED`          | `403`       | Public form anti-bot verification failed                                   |
| `WEBHOOK_SIGNATURE_INVALID` | `401`       | Razorpay HMAC signature verification failed                                |
| `NOT_FOUND`                 | `404`       | Target resource does not exist (or hidden by ownership)                    |
| `CONFLICT`                  | `409`       | Generic uniqueness or state conflict                                       |
| `ACTIVE_BOOKING_EXISTS`     | `409`       | User already has an active ambulance booking                               |
| `BOOKING_ALREADY_ASSIGNED`  | `409`       | Another rider already won the booking atomically                           |
| `OFFER_EXPIRED`             | `409`       | Booking offer expired before acceptance                                    |
| `RIDER_ALREADY_BUSY`        | `409`       | Rider is currently assigned to another active ride                         |
| `RIDER_LOCATION_STALE`      | `409`       | Rider GPS location is missing or older than configured staleness threshold |
| `IDEMPOTENCY_CONFLICT`      | `409`       | Same `Idempotency-Key` reused with a different request payload             |
| `RATE_LIMIT_EXCEEDED`       | `429`       | Caller exceeded allowed request window                                     |
| `EXTERNAL_PROVIDER_ERROR`   | `502`       | Upstream Razorpay or FCM error                                             |
| `INTERNAL_ERROR`            | `500`       | Unexpected unhandled server error (never expose raw DB internals)          |

---

## 4. Validation, Formatting & Pagination Standards

- **Validation Engine:** Zod schemas defined in `@workspace/shared` and imported into Edge Functions. Never trust raw `req.json()`.
- **Pagination Defaults:**
  - `page`: integer `>= 1` (default `1`)
  - `page_size`: integer `1..100` (default `20`)
  - `sort_by`: validated against an explicit per-endpoint allowlist (never interpolate user strings into SQL `ORDER BY`)
  - `sort_dir`: `'asc' | 'desc'` (default `'desc'`)
- **Common Primitive Schemas (in `@workspace/shared`):**
  - `uuidSchema`: RFC 4122 UUID
  - `phoneSchema`: E.164 regex (`/^\+[1-9]\d{7,14}$/`) with helper normalizing 10-digit Indian mobile numbers to `+91XXXXXXXXXX` when explicitly requested
  - `coordinateSchema`: `{ lat: number (-90..90), lng: number (-180..180) }`
  - `paiseSchema`: non-negative integer (`z.number().int().min(0)`)
  - `bloodGroupSchema`: enum `['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']`

---

## 5. Master API & RPC Contract Catalog (By Phase)

This catalog maps every planned backend operation to its exact layer, authorization requirement, and implementation phase so agents maintain consistent naming across Phases 1–10.

### Phase 1 — Backend Foundation & Health

| Type          | Name             | Auth   | Idempotent | Purpose                                                                                   |
| :------------ | :--------------- | :----- | :--------- | :---------------------------------------------------------------------------------------- |
| Edge Function | `health` (`GET`) | Public | Yes        | Verifies Edge Function runtime, DB connectivity, and returns app version/env (no secrets) |

### Phase 3 — Auth & Profile Management

| Type      | Name                                                          | Auth          | Idempotent | Purpose                                                                                                   |
| :-------- | :------------------------------------------------------------ | :------------ | :--------- | :-------------------------------------------------------------------------------------------------------- |
| PostgREST | `profiles` (`GET` / `PATCH` safe cols)                        | Active User   | Yes        | View/update own `full_name`, `avatar_url`                                                                 |
| RPC       | `get_my_session_context()`                                    | Authenticated | Yes        | Returns `profile`, `account_status`, `role`, `rider` summary (approval, online, subscription) in one call |
| RPC       | `admin_update_account_status(target_user_id, status, reason)` | Admin         | Yes        | Suspend, deactivate, or reactivate a user/rider (writes `audit_logs`)                                     |

### Phase 4 — Rider Management

| Type          | Name                                                                               | Auth                            | Idempotent | Purpose                                                                                                       |
| :------------ | :--------------------------------------------------------------------------------- | :------------------------------ | :--------- | :------------------------------------------------------------------------------------------------------------ |
| Edge Function | `public-rider-application` (`POST`)                                                | Public + Turnstile + Rate Limit | Optional   | Submits unauthenticated rider application from public website                                                 |
| Edge Function | `rider-apply` (`POST`)                                                             | Active User                     | Yes        | Submits authenticated in-app rider application + creates pending `riders` record                              |
| RPC           | `register_rider_document(document_type, storage_path, mime_type, file_size_bytes)` | Rider/Applicant                 | Yes        | Records metadata after uploading file to private `rider-documents` bucket                                     |
| RPC           | `set_rider_online_status(is_online)`                                               | Approved Rider                  | Yes        | Toggles availability; enforces approved status + active subscription + fresh location check when going online |
| RPC           | `admin_review_rider_application(application_id, decision, reason, linked_user_id)` | Admin                           | Yes        | Approves/rejects rider application, links/updates `riders` row, writes `audit_logs`                           |
| RPC           | `admin_verify_rider_document(document_id, status, reason)`                         | Admin                           | Yes        | Verifies or rejects a specific KYC document (writes `audit_logs`)                                             |
| RPC           | `admin_set_rider_status(rider_id, approval_status, reason)`                        | Admin                           | Yes        | Suspends or reactivates a rider, forces `is_online = false` on suspension (writes `audit_logs`)               |

### Phase 5 — Rider Subscriptions & Payments (Razorpay)

| Type          | Name                                 | Auth                    | Idempotent                       | Purpose                                                                                                                                               |
| :------------ | :----------------------------------- | :---------------------- | :------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `create-rider-subscription` (`POST`) | Approved Rider          | Required (`Idempotency-Key`)     | Creates Razorpay Subscription for active plan, inserts `rider_subscriptions` (`created`), returns `razorpay_subscription_id` & checkout details       |
| Edge Function | `cancel-rider-subscription` (`POST`) | Approved Rider / Admin  | Yes                              | Requests Razorpay subscription cancellation & syncs state                                                                                             |
| Edge Function | `sync-rider-subscription` (`POST`)   | Approved Rider / Admin  | Yes                              | Server-side reconciliation against Razorpay API if webhook delayed                                                                                    |
| Edge Function | `razorpay-webhook` (`POST`)          | Razorpay HMAC Signature | Strictly Idempotent (`event_id`) | Verifies signature, deduplicates via `webhook_events`, atomically updates `rider_subscriptions`, `subscription_payments`, and `riders.subscription_*` |

### Addendum A — Donations & Emergency Blood Broadcast Contracts

#### Phase 5 Additions — Public Monetary Donations

| Type          | Name                                                   | Auth                                             | Idempotent                       | Purpose                                                                                                                                                                                        |
| :------------ | :----------------------------------------------------- | :----------------------------------------------- | :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `create-donation-order` (`POST`)                       | Public (or Active User) + Turnstile + Rate Limit | Required (`Idempotency-Key`)     | Validates preset/custom amount + 80G fields (`donor_pan`, `donor_address`, `donor_name`), creates Razorpay Order, inserts `donations` (`created`), returns `razorpay_order_id` & public key ID |
| Edge Function | `razorpay-webhook` (`POST`)                            | Razorpay HMAC Signature                          | Strictly Idempotent (`event_id`) | Handles both subscription events AND donation order/payment events (`payment.captured`, `order.paid`, `payment.failed`), atomically generating `receipt_number` on capture                     |
| RPC           | `get_donation_receipt(donation_id, razorpay_order_id)` | Public / Donor / Admin                           | Yes                              | Returns safe public receipt fields (masked PAN `XXXXX1234X`, receipt number, amount, 80G registration details) when verified by matching `donation_id` + `razorpay_order_id`                   |

#### Phase 9 Additions — Emergency Blood Broadcasts (FCM + SMS)

| Type          | Name                                     | Auth                                             | Idempotent | Purpose                                                                                                                                                                                                                               |
| :------------ | :--------------------------------------- | :----------------------------------------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Edge Function | `public-blood-request` (`POST`)          | Public (or Active User) + Turnstile + Rate Limit | Optional   | Creates `blood_requests` row; when urgent/critical or needed within 24h (and `auto_broadcast_blood_requests = true`), resolves matching eligible accounts and dispatches both **FCM push notifications** and **emergency SMS alerts** |
| Edge Function | `admin-broadcast-blood-request` (`POST`) | Admin                                            | Yes        | Allows admin to manually trigger or re-trigger emergency FCM + SMS broadcast for an open blood request (writes `audit_logs`)                                                                                                          |

### Phase 6 — Ambulance Booking & Dispatch

| Type          | Name                                                 | Auth                          | Idempotent                   | Purpose                                                                                                                                                            |
| :------------ | :--------------------------------------------------- | :---------------------------- | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `create-booking` (`POST`)                            | Active User                   | Required (`Idempotency-Key`) | Validates coords/service area, calls `create_booking_and_dispatch_wave()` RPC, dispatches FCM offers to matched riders, returns booking + fallback emergency phone |
| Edge Function | `respond-booking-offer` (`POST`)                     | Approved Rider                | Yes                          | Calls atomic `accept_booking_offer()` or `reject_booking_offer()` RPC; on accept notifies user via FCM; on last-rejection triggers escalation                      |
| RPC           | `create_booking_and_dispatch_wave(...)`              | Active User (via EF)          | Yes                          | Validates bounds, creates booking, finds nearest eligible PostGIS riders, inserts Wave 1 `booking_offers`                                                          |
| RPC           | `accept_booking_offer(offer_id, agreed_fare_paise?)` | Approved Rider                | Yes                          | Atomic `FOR UPDATE` first-accept-wins; marks sibling offers `superseded`; enforces single active ride                                                              |
| RPC           | `reject_booking_offer(offer_id, reason?)`            | Approved Rider                | Yes                          | Marks offer `rejected`; escalates wave if all wave offers rejected                                                                                                 |
| RPC           | `process_expired_booking_offers()`                   | System (`pg_cron`) / Service  | Yes                          | Expires timed-out offers, launches next wave or transitions to `no_rider_available`                                                                                |
| Edge Function | `cancel-booking` (`POST`)                            | User / Assigned Rider / Admin | Yes                          | Calls `cancel_booking()` RPC with role-appropriate transition, notifies counterparty via FCM                                                                       |
| Edge Function | `admin-assign-rider` (`POST`)                        | Admin                         | Yes                          | Calls `admin_assign_or_reassign_rider()` RPC (manual dispatch or reassignment), logs audit event, sends FCM to user & rider(s)                                     |

### Phase 7 — Live Location & Ride Lifecycle

| Type          | Name                                                                      | Auth                                  | Idempotent | Purpose                                                                                                                                                              |
| :------------ | :------------------------------------------------------------------------ | :------------------------------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPC           | `upsert_rider_location(lat, lng, heading?, speed_mps?, accuracy_meters?)` | Approved Rider                        | Yes        | Upserts single row in `rider_locations` with PostGIS point and `updated_at = now()`                                                                                  |
| Edge Function | `update-ride-status` (`POST`)                                             | Assigned Rider                        | Yes        | Calls `transition_ride_status(booking_id, next_status, rider_reported_fare_paise?)` (`accepted -> arrived_at_pickup -> in_progress -> completed`), sends FCM to user |
| RPC           | `get_active_ride_tracking(booking_id)`                                    | Booking User / Assigned Rider / Admin | Yes        | Returns booking status, safe rider details, and current `rider_locations` only while ride is active                                                                  |

### Phase 8 — Fare Accountability, Feedback & Complaints

| Type          | Name                                                              | Auth           | Idempotent | Purpose                                                                                                                                                                                    |
| :------------ | :---------------------------------------------------------------- | :------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Function | `request-fare-change` (`POST`)                                    | Assigned Rider | Required   | Creates `pending` `fare_change_requests` row, sends FCM alert to user                                                                                                                      |
| Edge Function | `respond-fare-change` (`POST`)                                    | Booking User   | Yes        | Approves or rejects pending fare revision; on approval atomically updates `bookings.agreed_fare_paise` and logs `booking_events`                                                           |
| RPC           | `submit_user_fare_confirmation(booking_id, confirmed_fare_paise)` | Booking User   | Yes        | Records `user_confirmed_fare_paise`; automatically sets `fare_mismatch = true` and `fare_dispute_status = 'flagged'` if it differs from `rider_reported_fare_paise` or `agreed_fare_paise` |
| RPC           | `submit_ride_feedback(booking_id, rating, comment?)`              | Booking User   | Yes        | Creates feedback on a `completed` booking                                                                                                                                                  |
| RPC           | `submit_complaint(booking_id?, category, description)`            | Active User    | Yes        | Creates complaint linked optionally to booking & rider                                                                                                                                     |
| RPC           | `admin_resolve_fare_dispute(booking_id, status, notes)`           | Admin          | Yes        | Updates dispute review status + writes `audit_logs`                                                                                                                                        |
| RPC           | `admin_update_complaint(complaint_id, status, resolution_notes)`  | Admin          | Yes        | Updates complaint resolution + writes `audit_logs`                                                                                                                                         |

### Phase 9 — Blood Donation, Public Forms & Notifications

| Type          | Name                                                          | Auth                            | Idempotent | Purpose                                                                                                    |
| :------------ | :------------------------------------------------------------ | :------------------------------ | :--------- | :--------------------------------------------------------------------------------------------------------- |
| Edge Function | `public-blood-donor-register` (`POST`)                        | Public + Turnstile + Rate Limit | Optional   | Registers blood donor from public website (or logged-in user)                                              |
| Edge Function | `public-blood-request` (`POST`)                               | Public + Turnstile + Rate Limit | Optional   | Submits blood requirement enquiry and alerts admins                                                        |
| Edge Function | `public-contact-enquiry` (`POST`)                             | Public + Turnstile + Rate Limit | Optional   | Submits public NGO contact enquiry                                                                         |
| RPC           | `admin_update_blood_request(request_id, status, admin_notes)` | Admin                           | Yes        | Updates blood request status + writes `audit_logs`                                                         |
| RPC           | `register_device_token(fcm_token, platform, device_id?)`      | Active User                     | Yes        | Upserts FCM device token for push notifications                                                            |
| RPC           | `deactivate_device_token(fcm_token)`                          | Active User                     | Yes        | Marks token inactive on logout                                                                             |
| Edge Function | `dispatch-notification` (Internal)                            | Service Role Only               | Optional   | Sends FCM HTTP v1 notification, records delivery status in `notifications`, deactivates invalid FCM tokens |

### Phase 10 — Admin Analytics, Settings & Operations

| Type                      | Name                                                                                                                                | Auth  | Idempotent | Purpose                                                                                                                                                                     |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------- | :---- | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPC                       | `admin_get_dashboard_stats(from_date, to_date)`                                                                                     | Admin | Yes        | Returns daily bookings, completed/cancelled counts, total/online/approved riders, subscription metrics, blood donor/request stats, open complaints, flagged fare mismatches |
| RPC                       | `admin_update_service_settings(payload)`                                                                                            | Admin | Yes        | Updates operating radius, matching/timeout thresholds, emergency phone, active plan ID + writes `audit_logs`                                                                |
| Edge Function / PostgREST | Paginated admin queries (`riders`, `bookings`, `blood_donors`, `blood_requests`, `rider_subscriptions`, `audit_logs`, `complaints`) | Admin | Yes        | Standardized pagination, date-range filtering, blood-group filtering, and allowlisted sorting                                                                               |

---

## 6. Security & Testing Contract Checklist

Every Edge Function and RPC introduced in Phases 1–10 MUST satisfy these invariants before its task can be marked complete:

1. Input validated strictly with Zod (Edge Functions) and SQL constraints/guards (RPCs).
2. Caller identity derived exclusively from verified Supabase JWT (`supabase.auth.getUser()`), never from client-passed `user_id` body fields.
3. Role and status (`account_status = 'active'`, `role = 'admin'`, `approval_status = 'approved'`) checked server-side on every privileged request.
4. No secret values (`SUPABASE_SERVICE_ROLE_KEY`, Razorpay keys, FCM private key) logged or serialized in responses.
5. Automated tests cover both happy path AND negative authorization/concurrency cases.
