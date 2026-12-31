# Dhairya Foundation — API Conventions & Contracts

> **Status** — V2 design with retained baseline references.
> **Shared Contract Package:** `@workspace/shared` (`packages/shared`)  
> **Runtime Layers:** Supabase Edge Functions (Deno TS) + PostgreSQL RPCs + RLS-scoped PostgREST reads

---

## V2 contract catalogue

**Target, pending implementation.** V2 uses the transport, envelopes, validation and pagination below. Sections for prior ambulance dispatch are migration references. Keep existing authentication, finance, donation, blood, complaint and device endpoints unless overridden. See [relations](database-design.md) and [states](booking-state-machines.md).

### Calling conventions

Names below identify authenticated PostgreSQL RPCs unless identified as Edge Functions. Public argument names follow existing `p_` conventions. Caller identity is always derived from the session. IDs are UUIDs, instants ISO 8601 with offset, dates local YYYY-MM-DD, money integer paise and points WGS84 latitude/longitude plus a nonempty address. Lists return paginated items ordered by a stable ID tie-breaker. Validate in shared Zod schemas and repeat invariants on the server.

Every write takes a UUID idempotency key via RPC parameter or Edge header, scoped by actor and operation. Store the input digest and result for 24 hours. Reject different payloads reusing a key. Enforce business uniqueness beyond that period. Return committed IDs on replay after authorization. Recheck ownership, role, state and deadline on every call. External integrations run only in Edge Functions.

### Directory, onboarding and calendar

| Caller | Operation and inputs | Result |
|---|---|---|
| Signed-in | `list_service_cities()`, `resolve_service_city(pickup)`, `list_facilities()` | Active codes and labels or one pickup city |
| Applicant | `submit_driver_application(profile, city_id, vehicle_id, document_ids, portrait_id, rate_paise_per_km)` | Application ID and review status. Reuse private `register_rider_document` process |
| Applicant | `register_ambulance(number, model, category, facility_ids)` | Owned pending vehicle ID. Revalidate changes |
| Applicant | Edge `upload_ambulance_photo(vehicle_id, image)`, `upload_driver_photo(image)` | Private pending display asset ID. Validate owner, MIME and size |
| Applicant or driver | `update_driver_rate(rate_paise_per_km)`, approved driver only for `set_request_availability(enabled)` | Effective rate or eligibility and block reasons |
| Applicant or driver | `set_driver_schedule(weekly_windows, revision)`, `block_driver_availability(start, end, revision)` | New revision or conflicting booking IDs visible to the driver |
| Driver | `get_driver_calendar(from, to)` | Own rules, exceptions, blocks and upcoming assignments |
| Request owner | `get_available_slots(response_id, from_date, to_date, booking_id?)` | Selectable starts and expected ends within horizon, in IST. Empty means choose another time or driver |

### Request and comparison

| Caller | Operation and inputs | Result |
|---|---|---|
| User | `create_ambulance_request(pickup, destination)` | ID, status, distance_metres, expires_at and helpline. Resolve city, rate-limit, persist all invitations and enqueue delivery atomically |
| Owner | `get_my_requests(status?)`, `cancel_ambulance_request(request_id)` | Request summaries with deadline, status and any booking ID, or cancelled state |
| Driver | `list_incoming_requests(status?)` | Invitation ID, coarse route, distance, own rate preview, estimate, deadline and response status |
| Invited driver | `accept_request(recipient_id, expected_rate_paise_per_km)`, `reject_request(recipient_id)`, `withdraw_response(response_id)` | Response ID, state, frozen terms when accepted and deadline. No booking is created |
| Owner | Edge-backed `get_request_responses(request_id, category?, sort?)`, `get_ambulance_profile(response_id)` | Accepted cards or selected card details. Sort by acceptance time, fare ascending or rating descending. Use authorized projections and recheck response visibility before signing images in the Edge layer |

A card contains `response_id`, `driver_name`, `driver_photo_url`, `ambulance_photo_url`, `verified`, `category`, `facilities`, nullable `average_rating`, `review_count`, `rate_paise_per_km`, `estimated_fare_paise` and `expires_at`. Ratings aggregate completed feedback only. Return no contact, document or calendar details.

### Booking and operations

| Caller | Operation and inputs | Result |
|---|---|---|
| Owner | `confirm_selected_booking(request_id, response_id, start_at, payment_method)` | Booking ID, code, confirmed status, scheduled start, agreed fare and revision. Revalidate and reserve in one transaction |
| Owner | `reschedule_booking(booking_id, start_at, revision)` | Same booking, new schedule and revision. Ignore new-request toggle for existing commitments but require continued approval and free time |
| Party or admin | `cancel_booking(booking_id, reason)` | Actor, cancelled status and released interval. Preserve legacy branch for prior bookings |
| Party | `get_my_bookings(status?)`, `get_live_location(booking_id)` | Authorized summaries or active coordinates, timestamp and freshness |
| Assigned driver | `start_pickup(booking_id)`, `transition_ride_status(booking_id, next_status)` | Updated journey and event time. Reuse authorized location upsert, fare, feedback and collection APIs with V2 states |
| Admin | `admin_review_driver(application_id, decisions, reason)`, `admin_manage_service_city(city, boundary, active)`, `admin_manage_facility(code, label, active)` | Audited review, coverage or catalogue change with ID and status |
| Admin | `admin_list_requests(city_id?, status?, date?)`, `admin_record_no_show(booking_id, evidence)` | Funnel counts or audited terminal outcome. Extend existing user, rider, booking, dispute, settings and complaint operations |
| Internal only | `expire_ambulance_requests()`, Edge `deliver-booking-notifications` | Bounded expiry and due delivery batches with processed, skipped and failed counts |

### Client mappings

For rescheduling use `get_available_slots` with the selected response and the owning confirmed booking ID as optional context. Validate the association, authorize the owner, exclude only that booking’s current range and recheck the revision at write time. For a new reservation accept only a response on an open request. Transport correlation IDs in metadata are independent of business request IDs in data.

### Failure contract

Use the existing error envelope and mirror domain codes in the shared registry and Edge layer. Never disclose another party's reservation.

| HTTP | V2 cases | Recovery |
|---|---|---|
| 400 | `UNSUPPORTED_PICKUP`, `AMBIGUOUS_CITY`, `INVALID_SCHEDULE`, `INVALID_RATE` | Correct inputs |
| 403 | `FORBIDDEN`, `DRIVER_INELIGIBLE`, `COMMISSION_DUES_LIMIT_REACHED` | Stop and recheck role or eligibility |
| 409 | `REQUEST_ALREADY_OPEN`, `REQUEST_CLOSED`, `RESPONSE_UNAVAILABLE`, `RATE_CHANGED`, `SLOT_UNAVAILABLE`, `SCHEDULE_CONFLICT`, `STALE_REVISION`, `IDEMPOTENCY_CONFLICT` | Reload authorized state. On slot conflict keep the request open if still valid |
| 410 | `REQUEST_EXPIRED` | Close the list and offer an explicit retry |
| 429 | `RATE_LIMITED` | Respect retry delay without a new broadcast |

Zero recipients is a successful terminal request. Failed FCM is an independent delivery outcome. Retire creation and offer endpoints only under the [migration procedure](migration-roadmap.md).

### Dispatch compatibility

| Existing entry point | V2 replacement |
|---|---|
| `create-booking`, `create_booking_and_dispatch_wave`, `dispatch_next_booking_wave` | `create_ambulance_request` and a single recipient snapshot |
| `respond-booking-offer`, `accept_booking_offer`, `reject_booking_offer` | Independent `accept_request`, `reject_request` and `withdraw_response` calls |
| `process_expired_booking_offers` | `expire_ambulance_requests` closes outstanding interest without escalation |
| `estimate_ambulance_fare` using a global rate | One request distance and per-response driver pricing |
| `admin-assign-rider`, `admin_assign_or_reassign_rider` | Staff assistance and a new user selection for a different driver |

While paused or when a caller uses the wrong creation path, return HTTP 409 with `INTAKE_PAUSED` or `CLIENT_UPGRADE_REQUIRED` as appropriate. Do not block service of existing confirmed bookings.

## Shared conventions and baseline reference

The Phase 01–10 catalogue below documents compatibility. Old assignment, wave and tracking permissions apply only to legacy bookings. For V2, use the operations and visibility rules above.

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
| Edge Function | `public-blood-request` (`POST`)                               | Public + Turnstile + Rate Limit, or Active User without Turnstile + 5/h per account ([ADR-014](decisions/014-signed-in-blood-request-without-turnstile.md)) | Optional   | Creates `blood_requests` row; when urgent/critical or needed within 24h (and `auto_broadcast_blood_requests = true`), broadcasts FCM push + SMS alerts |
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
