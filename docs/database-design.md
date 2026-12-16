# Dhairya Foundation — Database Design & Security Specification

> **Status** — V2 design with retained baseline references.
> **Database Engine:** PostgreSQL 15+ (Supabase Managed) with `postgis`, `pgcrypto`, `pg_cron`  
> **Schema Policy:** Forward-only timestamped SQL migrations in `supabase/migrations/`. Never edit schemas manually via dashboard.

---

## V2 target · Phases 11–22

This section overrides the Phase 01–10 baseline below for all V2 ambulance writes and reads. Unchanged identity, payment, donation, blood, complaint and audit definitions still apply. Schema work is future, additive and forward-only. See [transitions](booking-state-machines.md), [API](api-contracts.md) and [rollout](migration-roadmap.md).

```mermaid
erDiagram
    RIDERS ||--o{ DRIVER_SERVICE_LOCATIONS : serves
    SERVICE_CITIES ||--o{ DRIVER_SERVICE_LOCATIONS : includes
    RIDERS ||--o{ AMBULANCES : registers
    AMBULANCES ||--o{ AMBULANCE_FACILITY_ASSIGNMENTS : provides
    AMBULANCE_FACILITIES ||--o{ AMBULANCE_FACILITY_ASSIGNMENTS : labels
    PROFILES ||--o{ AMBULANCE_REQUESTS : submits
    AMBULANCE_REQUESTS ||--o{ REQUEST_RECIPIENTS : invites
    RIDERS ||--o{ REQUEST_RECIPIENTS : receives
    REQUEST_RECIPIENTS ||--|| DRIVER_RESPONSES : tracks
    AMBULANCE_REQUESTS ||--o| BOOKINGS : confirms
    DRIVER_RESPONSES ||--o| BOOKINGS : selected
    BOOKINGS ||--o| BOOKING_SCHEDULE_BLOCKS : reserves
```

### Relations and invariants

Use UUID keys, explicit FKs with restricted deletion for historical references, UTC timestamps, integer paise and the existing rider ID for driver identity. Add created/updated timestamps and review actor/time where applicable. All statuses follow the linked transition tables.

| Relation | Columns and constraints | Lookup or policy |
|---|---|---|
| `service_cities` | Unique city code, label, active flag and valid geographic boundary | GiST boundary, reject ambiguous active coverage |
| `driver_service_locations` | Unique rider/city pair, approval and active flags | Index active city then rider |
| `ambulances` | Rider, unique normalized registration, model, category (basic, medium, advanced), review state, primary flag | At most one approved primary per driver. No automatic equivalence with old vehicle types |
| `ambulance_facilities`, `ambulance_facility_assignments` | Unique catalogue code and label, active flag. Unique vehicle/facility pair with verification | Display verified entries only |
| `ambulance_photos` | Vehicle, owner, unique private object path, version and review state | One approved current vehicle image. Keep approved portrait reference on rider separately |
| `rider_applications`, `rider_documents`, `riders` | Proposed profile and approval evidence, distinct Aadhaar evidence, approved portrait, positive `rate_paise_per_km`, `requests_enabled` default false | Existing private scans never qualify as display assets. Retain original KYC and application history |
| `driver_availability_rules`, `driver_availability_exceptions` | Rider, weekday with local start/end or dated blocked interval, positive duration, revision | Rider/day and rider/time indexes. Coalesce availability before subtracting blocks |
| `ambulance_requests` | Owner, pickup city, both pins and addresses, coarse labels, positive distance metres, status and expiry | Owner/time, collecting expiry and one collecting request per owner. Expire stale rows under lock before replacement |
| `request_recipients` | Unique request/rider pair, vehicle, invitation timestamp and delivery reference | Rider/time inbox. Snapshot every eligible driver once. The invitation is the driver inbox entry |
| `driver_responses` | Unique recipient, request and rider bound by composite FK to invitation, status, response time, frozen rate and estimate on acceptance | Request/status/time index. Unique partial selected response per request |
| `bookings` | V2 links request, selected response and vehicle. Preserve owner, assigned rider, pins, code, payment and financial snapshots. Add scheduled start, expected end, revision and actor-specific termination details | Unique non-null request and response. Validate owner, rider, vehicle and request match. Require all V2 links together. Add user_selected dispatch mode and V2 states. Keep historical rows unmodified |
| `booking_schedule_blocks` | Unique booking, rider, vehicle, owner, occupied `tstzrange`, release timestamp | Separate GiST exclusions on rider and vehicle for overlapping unreleased intervals. Prevent overlapping owner bookings too. Use `btree_gist` for UUID equality. Endpoints are [start, end) |
| `booking_events`, `notifications` | Append request/response events with nullable booking reference and subject check. Persist unique delivery intents, due time, revision, retry state and per-device results | Index pending due time, subject/time and recipient. Preserve prior booking and blood notification records |
| `service_settings` | Add intake mode, positive scheduling and expiry settings, reminder offsets and rate-limit controls | Expose safe display settings only. Keep old pricing and radius fields for baseline reads |

### Applicant identity and access

An authenticated profile can start an owned draft before driver approval. Allocate a pending rider identity on first draft creation so vehicle, schedule and evidence references have a stable owner. This creates no active driver privilege. Only audited review may activate a verified application. Treat an approved display portrait and the private identity scan as separate asset IDs.

### Confirmation and release transaction

1. Use one consistent lock order across responses, expiry, edits and confirmation. Lock request, affected rider and vehicle, then relevant availability, responses and booking rows in stable ID order. Serialize eligibility changes with these locks. Recompute against current committed state. An idempotent replay returns the same booking.
2. Verify caller owns the collecting request, server time precedes expiry, response is accepted and matches the approved recipient and vehicle, and the start is still available. Lock out concurrent user confirmations by the unique request link.
3. Insert booking with frozen quote, commission and schedule block. Mark winner selected, close siblings, confirm request, append audit events and enqueue notifications. A conflict rolls everything back. Map range conflicts to `SLOT_UNAVAILABLE`.
4. Reschedule by replacing the range and incrementing revision in one transaction. Release on cancellation or no-show. Keep completed blocks through turnaround. A late finish may conflict with a later reservation. Preserve both records, block new starts during the overrun and turnaround using actual timestamps, and alert staff.
5. Scope `idx_bookings_one_active_per_rider` and `idx_bookings_one_active_per_user` to legacy commitments and live journey guards. Future confirmations use range constraints. Keep one live ride per rider, vehicle and user across both models. Block conflicting legacy assignments during cutover.

### Access and storage

Apply explicit grants plus RLS on every public relation. Revoke anonymous and generic client writes. Authorize mutations inside RPCs against current server roles. Restrict elevated helpers to private schemas, fix search paths and restrict execution. See [Supabase Data API controls](https://supabase.com/docs/guides/api/securing-your-api).

| Reader | Allowed V2 projection |
|---|---|
| Signed-in user | Active city labels and facility catalogue, own requests, safe comparison fields for accepted responses, free starts only, own bookings and feedback |
| Driver | Own application, documents, vehicle, schedule and response, coarse assigned invitation fields, exact addresses and contact only for a confirmed assignment through transport |
| Admin | Authorized operational review with audit. Restrict document and location access to relevant duties |
| Others | No raw request, response, calendar, KYC, contact or GPS access |

Store approved display images in a separate private bucket with versioned owner paths. Validate MIME, size and ownership. Issue short-lived authorized URLs after rechecking membership. Keep verification files private. Realtime emits only authorized invalidation IDs or safe projections. Refetch after reconnect and permission changes. Expose the current assigned GPS row only from departure until termination. Prevent direct table reads from bypassing projections. Retain booking, financial, complaint and audit history. Expire obsolete delivery jobs and revoke replaced image access. Never copy sensitive documents into events.

## Baseline reference · Phases 01–10

The following sections preserve the original schema inventory, including old dispatch tables, settings, RLS and state names for migration. Apply the V2 overrides above before reusing any ambulance rule.

## 1. Global Database Conventions

### 1.1 Extensions & Schemas

- Install Supabase extensions in the `extensions` schema:
  - `postgis` (`extensions.geography`, `extensions.ST_DWithin`, `extensions.ST_Distance`, `extensions.ST_Covers`, `extensions.ST_SetSRID`, `extensions.ST_MakePoint`)
  - `pgcrypto` (`gen_random_uuid()`)
  - `pg_cron` (for scheduled offer expiry in Phase 6)
- All application tables live in the `public` schema.
- Every `SECURITY DEFINER` function MUST explicitly declare `SET search_path = public, extensions, pg_temp;`.

### 1.2 Naming, Types & Money Standards

- **Identifiers:** `snake_case`, plural table names (`profiles`, `riders`, `bookings`), singular column names.
- **Primary Keys:** `uuid DEFAULT gen_random_uuid() PRIMARY KEY` (except `profiles.id`, `rider_locations.rider_id`, and singleton `service_settings.id = 1`).
- **Timestamps:** Always `timestamptz` (UTC). Every mutable entity includes `created_at` and `updated_at` maintained by `public.set_updated_at()`.
- **Currency / Monetary Values:** Stored strictly as integer **paise** (`integer` or `bigint`, `100` paise = ₹1 INR) to eliminate floating-point rounding drift.
- **Commission Rates:** Stored strictly as integer **basis points** (`commission_rate_bps`, `0..5000`, where `100` bps = `1.00%`, `200` bps = `2.00%`, `250` bps = `2.50%`, `300` bps = `3.00%`).
- **Phone Numbers:** Normalized E.164 strings (e.g., `+919876543210`).
- **Geospatial Columns:** `extensions.geography(Point, 4326)` and `extensions.geography(Polygon, 4326)`. Always construct points as `(longitude, latitude)` (`ST_MakePoint(lng, lat)`).

---

## 2. Custom PostgreSQL Enums

| Enum Name                      | Allowed Values                                                                                                                                                                         | Used In                                                                                       |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| `user_role`                    | `user`, `admin`                                                                                                                                                                        | `profiles.role`                                                                               |
| `account_status`               | `active`, `suspended`, `deactivated`                                                                                                                                                   | `profiles.account_status`                                                                     |
| `rider_approval_status`        | `pending`, `approved`, `rejected`, `suspended`                                                                                                                                         | `riders.approval_status`, `rider_applications.status`                                         |
| `rider_document_type`          | `driving_license`, `aadhaar_or_id`, `vehicle_rc`, `vehicle_insurance`, `ambulance_permit`, `profile_photo`                                                                             | `rider_documents.document_type`                                                               |
| `document_verification_status` | `pending`, `verified`, `rejected`                                                                                                                                                      | `rider_documents.verification_status`                                                         |
| `payment_status`               | `created`, `authorized`, `captured`, `failed`, `refunded`                                                                                                                              | `ride_payments.status`, `rider_commission_settlements.status`, `bookings.ride_payment_status` |
| `ride_payment_method`          | `cash`, `online`                                                                                                                                                                       | `bookings.payment_method`                                                                     |
| `commission_ledger_entry_type` | `cash_ride_commission`, `online_ride_commission`, `settlement_payment`, `admin_adjustment`                                                                                             | `rider_commission_ledger.entry_type`                                                          |
| `commission_settlement_method` | `razorpay_online`, `admin_manual`                                                                                                                                                      | `rider_commission_settlements.settlement_method`                                              |
| `donation_status`              | `created`, `authorized`, `captured`, `failed`, `refunded`                                                                                                                              | `donations.status`                                                                            |
| `booking_status`               | `requested`, `offering`, `accepted`, `arrived_at_pickup`, `in_progress`, `completed`, `no_rider_available`, `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin`, `expired` | `bookings.status`                                                                             |
| `offer_status`                 | `pending`, `accepted`, `rejected`, `expired`, `superseded`                                                                                                                             | `booking_offers.status`                                                                       |
| `fare_change_status`           | `pending`, `approved`, `rejected`, `expired`                                                                                                                                           | `fare_change_requests.status`                                                                 |
| `fare_dispute_status`          | `none`, `flagged`, `under_review`, `resolved`                                                                                                                                          | `bookings.fare_dispute_status`                                                                |
| `blood_group`                  | `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`                                                                                                                                       | `blood_donors.blood_group`, `blood_requests.blood_group`                                      |
| `blood_request_urgency`        | `normal`, `urgent`, `critical`                                                                                                                                                         | `blood_requests.urgency`                                                                      |
| `blood_request_status`         | `open`, `in_progress`, `fulfilled`, `cancelled`, `expired`                                                                                                                             | `blood_requests.status`                                                                       |
| `complaint_status`             | `open`, `in_review`, `resolved`, `dismissed`                                                                                                                                           | `complaints.status`                                                                           |
| `device_platform`              | `android`, `ios`, `web`                                                                                                                                                                | `device_tokens.platform`                                                                      |
| `notification_delivery_status` | `pending`, `sent`, `partial`, `failed`, `skipped`                                                                                                                                      | `notifications.fcm_status`                                                                    |
| `sms_delivery_status`          | `not_applicable`, `pending`, `sent`, `failed`, `skipped`                                                                                                                               | `notifications.sms_status`                                                                    |

> **Migration Note (ADR-006):** Legacy `subscription_status` enum, `rider_subscriptions`, and `subscription_payments` created in Phase 2 are cleanly dropped in the forward-only Phase 3b alignment migration.

---

## 3. Core Tables & Schema Specification

### 3.1 Identity & Access (`profiles`)

Maps 1:1 with `auth.users`. Auto-created via `AFTER INSERT ON auth.users` (`handle_new_user()`) and synced via `AFTER UPDATE OF email, phone ON auth.users` (`handle_auth_user_updated()`).

| Column                      | Type & Constraints                                             | Notes                                                                |
| :-------------------------- | :------------------------------------------------------------- | :------------------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | **Protected**                                                        |
| `full_name`                 | `text NOT NULL DEFAULT ''`                                     | Editable by user                                                     |
| `email`                     | `text UNIQUE`                                                  | **Protected:** Lowercased/trimmed mirror from Auth (`NULL` if empty) |
| `phone`                     | `text UNIQUE`                                                  | **Protected:** E.164 mirror from Auth (`NULL` if empty)              |
| `avatar_url`                | `text`                                                         | Editable by user                                                     |
| `blood_alert_opt_in`        | `boolean NOT NULL DEFAULT true`                                | Editable by user; controls emergency blood push + SMS alerts         |
| `role`                      | `user_role NOT NULL DEFAULT 'user'`                            | **Protected:** Service role / admin RPC only                         |
| `account_status`            | `account_status NOT NULL DEFAULT 'active'`                     | **Protected:** Controls platform access                              |
| `status_reason`             | `text`                                                         | **Protected:** Admin reason for suspension/deactivation              |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                           | Auto-maintained                                                      |

- **Column Protection Trigger (`guard_profile_protected_columns`):** Rejects client updates modifying `id`, `email`, `phone`, `role`, `account_status`, or `status_reason` unless `app.bypass_column_guard = 'on'` or `service_role`.

---

### 3.2 Rider Onboarding, Profiles, Dues & Documents

#### `rider_applications`

Supports both unauthenticated public website applications (`user_id IS NULL`) and authenticated mobile applications (`user_id IS NOT NULL`).

| Column                      | Type & Constraints                                                  | Notes                                                              |
| :-------------------------- | :------------------------------------------------------------------ | :----------------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                        |                                                                    |
| `user_id`                   | `uuid REFERENCES profiles(id) ON DELETE SET NULL`                   | Null if submitted anonymously on public web                        |
| `full_name`                 | `text NOT NULL`                                                     |                                                                    |
| `phone`                     | `text NOT NULL`                                                     | E.164 normalized                                                   |
| `email`                     | `text`                                                              | Optional on public form                                            |
| `city_area`                 | `text NOT NULL`                                                     | Locality within operating city                                     |
| `vehicle_number`            | `text NOT NULL`                                                     | Uppercased vehicle registration                                    |
| `vehicle_type`              | `text NOT NULL`                                                     | `basic_life_support`, `advanced_life_support`, `patient_transport` |
| `driving_license_number`    | `text NOT NULL`                                                     |                                                                    |
| `experience_years`          | `smallint CHECK (experience_years >= 0 AND experience_years <= 60)` |                                                                    |
| `notes`                     | `text`                                                              |                                                                    |
| `status`                    | `rider_approval_status NOT NULL DEFAULT 'pending'`                  |                                                                    |
| `reviewed_by`               | `uuid REFERENCES profiles(id)`                                      |                                                                    |
| `reviewed_at`               | `timestamptz`                                                       |                                                                    |
| `rejection_reason`          | `text`                                                              | Required when status = `rejected`                                  |
| `source`                    | `text NOT NULL CHECK (source IN ('public_web', 'mobile_app'))`      |                                                                    |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                |                                                                    |

#### `riders`

Active operational rider entity linked 1:1 to `profiles`.

| Column                          | Type & Constraints                                                     | Notes                                                                                  |
| :------------------------------ | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| `id`                            | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                           |                                                                                        |
| `user_id`                       | `uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE RESTRICT`      | One rider profile per user                                                             |
| `application_id`                | `uuid REFERENCES rider_applications(id)`                               | Source application link                                                                |
| `approval_status`               | `rider_approval_status NOT NULL DEFAULT 'pending'`                     | **Protected:** Admin/service only                                                      |
| `approved_by`                   | `uuid REFERENCES profiles(id)`                                         | **Protected**                                                                          |
| `approved_at`                   | `timestamptz`                                                          | **Protected**                                                                          |
| `suspension_reason`             | `text`                                                                 | **Protected**                                                                          |
| `vehicle_number`                | `text NOT NULL`                                                        |                                                                                        |
| `vehicle_type`                  | `text NOT NULL`                                                        |                                                                                        |
| `vehicle_model`                 | `text`                                                                 |                                                                                        |
| `driving_license_number`        | `text NOT NULL`                                                        |                                                                                        |
| `emergency_contact_phone`       | `text`                                                                 |                                                                                        |
| `is_online`                     | `boolean NOT NULL DEFAULT false`                                       | Set `true` only via RPC when approved + not dues-blocked + fresh in-area location      |
| `last_online_at`                | `timestamptz`                                                          |                                                                                        |
| `unpaid_cash_rides_count`       | `integer NOT NULL DEFAULT 0 CHECK (unpaid_cash_rides_count >= 0)`      | **Protected:** Incremented on cash ride completion; reset to 0 on dues settlement      |
| `commission_due_paise`          | `bigint NOT NULL DEFAULT 0 CHECK (commission_due_paise >= 0)`          | **Protected:** Accumulated NGO commission owed from unpaid cash rides                  |
| `online_earnings_payable_paise` | `bigint NOT NULL DEFAULT 0 CHECK (online_earnings_payable_paise >= 0)` | **Protected:** Net rider earnings owed by NGO from captured online ride payments       |
| `is_dues_blocked`               | `boolean NOT NULL DEFAULT false`                                       | **Protected:** Auto-set `true` when `unpaid_cash_rides_count >= max_unpaid_cash_rides` |
| `last_commission_settled_at`    | `timestamptz`                                                          | **Protected**                                                                          |
| `created_at` / `updated_at`     | `timestamptz NOT NULL DEFAULT now()`                                   |                                                                                        |

- **Column Protection Trigger (`guard_rider_protected_columns`):** Prevents riders from self-editing `approval_status`, `approved_by`, `approved_at`, `suspension_reason`, `unpaid_cash_rides_count`, `commission_due_paise`, `online_earnings_payable_paise`, `is_dues_blocked`, or `last_commission_settled_at`.

#### `rider_documents`

Metadata linking uploaded private KYC files in Supabase Storage (`rider-documents` bucket).

| Column                      | Type & Constraints                                                            | Notes                                            |
| :-------------------------- | :---------------------------------------------------------------------------- | :----------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                  |                                                  |
| `rider_id`                  | `uuid NOT NULL REFERENCES riders(id) ON DELETE CASCADE`                       |                                                  |
| `document_type`             | `rider_document_type NOT NULL`                                                |                                                  |
| `storage_path`              | `text NOT NULL UNIQUE`                                                        | Format: `{user_id}/{document_type}/{uuid}.{ext}` |
| `mime_type`                 | `text NOT NULL`                                                               |                                                  |
| `file_size_bytes`           | `integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880)` | Max 5 MB                                         |
| `verification_status`       | `document_verification_status NOT NULL DEFAULT 'pending'`                     | **Protected:** Admin only                        |
| `verified_by`               | `uuid REFERENCES profiles(id)`                                                |                                                  |
| `verified_at`               | `timestamptz`                                                                 |                                                  |
| `rejection_reason`          | `text`                                                                        |                                                  |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                          |                                                  |

---

### 3.3 Live Location (`rider_locations`)

Strictly **one row per rider** updated via `UPSERT`.

| Column            | Type & Constraints                                                  | Notes                                |
| :---------------- | :------------------------------------------------------------------ | :----------------------------------- |
| `rider_id`        | `uuid PRIMARY KEY REFERENCES riders(id) ON DELETE CASCADE`          | Enforces single row per rider        |
| `location`        | `extensions.geography(Point, 4326) NOT NULL`                        | Synced from `(longitude, latitude)`  |
| `latitude`        | `double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90)`     |                                      |
| `longitude`       | `double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180)`  |                                      |
| `heading`         | `real CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360))` |                                      |
| `speed_mps`       | `real CHECK (speed_mps IS NULL OR speed_mps >= 0)`                  |                                      |
| `accuracy_meters` | `real CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0)`      |                                      |
| `updated_at`      | `timestamptz NOT NULL DEFAULT now()`                                | Freshness clock (stale after 45–60s) |

- **Indexes:** `GIST (location)`, `(updated_at DESC)`.

---

### 3.4 Online Ride Payments, Commission Settlements, Ledger & Public Donations (Razorpay)

#### `ride_payments`

Tracks Razorpay Orders for users paying for an ambulance booking online (`bookings.payment_method = 'online'`).

| Column                      | Type & Constraints                                                | Notes                                                    |
| :-------------------------- | :---------------------------------------------------------------- | :------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                      |                                                          |
| `booking_id`                | `uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT`        | Target booking                                           |
| `user_id`                   | `uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`        | Paying user                                              |
| `rider_id`                  | `uuid REFERENCES riders(id) ON DELETE RESTRICT`                   | Assigned rider                                           |
| `razorpay_order_id`         | `text NOT NULL UNIQUE`                                            | Razorpay `order_...` ID                                  |
| `razorpay_payment_id`       | `text UNIQUE`                                                     | Populated on verified webhook capture                    |
| `gross_amount_paise`        | `integer NOT NULL CHECK (gross_amount_paise > 0)`                 | Total ride fare charged to user                          |
| `commission_rate_bps`       | `integer NOT NULL CHECK (commission_rate_bps BETWEEN 0 AND 5000)` | Snapshot from booking                                    |
| `commission_amount_paise`   | `integer NOT NULL CHECK (commission_amount_paise >= 0)`           | NGO cut deducted at source                               |
| `rider_net_amount_paise`    | `integer NOT NULL CHECK (rider_net_amount_paise >= 0)`            | `gross_amount_paise - commission_amount_paise` (`CHECK`) |
| `currency`                  | `text NOT NULL DEFAULT 'INR'`                                     |                                                          |
| `status`                    | `payment_status NOT NULL DEFAULT 'created'`                       | Synced strictly via verified Razorpay webhook            |
| `paid_at`                   | `timestamptz`                                                     |                                                          |
| `failure_reason`            | `text`                                                            |                                                          |
| `raw_payload`               | `jsonb NOT NULL DEFAULT '{}'`                                     | Sanitized event subset                                   |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                              |                                                          |

- **Constraints & Indexes:**
  - `CHECK (gross_amount_paise = commission_amount_paise + rider_net_amount_paise)`
  - Partial unique index allowing at most one `captured` online payment per booking:
    ```sql
    CREATE UNIQUE INDEX idx_ride_payments_one_captured_per_booking
      ON ride_payments (booking_id)
      WHERE status = 'captured';
    ```
  - Indexes on `(booking_id, created_at DESC)`, `(user_id, created_at DESC)`, `(rider_id, created_at DESC)`.

#### `rider_commission_settlements`

Tracks payments made by riders (via Razorpay Order or admin-recorded offline handover) to clear accumulated cash-ride commission dues and lift `is_dues_blocked`.

| Column                      | Type & Constraints                                                | Notes                                                 |
| :-------------------------- | :---------------------------------------------------------------- | :---------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                      |                                                       |
| `rider_id`                  | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT`          | Paying rider                                          |
| `settlement_method`         | `commission_settlement_method NOT NULL DEFAULT 'razorpay_online'` | `'razorpay_online'` or `'admin_manual'`               |
| `razorpay_order_id`         | `text UNIQUE`                                                     | Required when `settlement_method = 'razorpay_online'` |
| `razorpay_payment_id`       | `text UNIQUE`                                                     | Populated on verified webhook capture                 |
| `amount_paise`              | `bigint NOT NULL CHECK (amount_paise > 0)`                        | Commission amount being settled                       |
| `rides_covered_count`       | `integer NOT NULL DEFAULT 0 CHECK (rides_covered_count >= 0)`     | Unpaid cash rides cleared by this settlement          |
| `currency`                  | `text NOT NULL DEFAULT 'INR'`                                     |                                                       |
| `status`                    | `payment_status NOT NULL DEFAULT 'created'`                       | `'captured'` immediately for `admin_manual`           |
| `paid_at`                   | `timestamptz`                                                     |                                                       |
| `recorded_by_admin_id`      | `uuid REFERENCES profiles(id)`                                    | Required when `settlement_method = 'admin_manual'`    |
| `failure_reason`            | `text`                                                            |                                                       |
| `notes`                     | `text`                                                            | Admin receipt reference / remarks                     |
| `raw_payload`               | `jsonb NOT NULL DEFAULT '{}'`                                     |                                                       |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                              |                                                       |

- **Indexes:** `(rider_id, created_at DESC)`, partial unique index preventing multiple simultaneous open Razorpay settlement orders per rider (`WHERE settlement_method = 'razorpay_online' AND status IN ('created', 'authorized')`).

#### `rider_commission_ledger` (Immutable Append-Only Accounting Trail)

Records every commission accrual (cash or online ride) and every settlement or admin adjustment.

| Column                           | Type & Constraints                                                    | Notes                                                                           |
| :------------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| `id`                             | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                          |                                                                                 |
| `rider_id`                       | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT`              |                                                                                 |
| `booking_id`                     | `uuid REFERENCES bookings(id) ON DELETE SET NULL`                     | Linked ride (for ride commissions)                                              |
| `settlement_id`                  | `uuid REFERENCES rider_commission_settlements(id) ON DELETE SET NULL` | Linked settlement (for settlement payments)                                     |
| `entry_type`                     | `commission_ledger_entry_type NOT NULL`                               |                                                                                 |
| `commission_delta_paise`         | `bigint NOT NULL`                                                     | Positive = rider owes NGO; negative = rider settled; `0` if pre-deducted online |
| `rider_net_earnings_delta_paise` | `bigint NOT NULL DEFAULT 0`                                           | Positive on online ride capture; negative on NGO payout to rider                |
| `unpaid_cash_rides_delta`        | `integer NOT NULL DEFAULT 0`                                          | `+1` on cash ride completion; `-N` on settlement                                |
| `commission_due_after_paise`     | `bigint NOT NULL CHECK (commission_due_after_paise >= 0)`             | Running due balance snapshot                                                    |
| `unpaid_cash_rides_after`        | `integer NOT NULL CHECK (unpaid_cash_rides_after >= 0)`               | Running unpaid cash ride count snapshot                                         |
| `notes`                          | `text`                                                                |                                                                                 |
| `created_by`                     | `uuid REFERENCES profiles(id) ON DELETE SET NULL`                     | Null for system/webhook                                                         |
| `created_at`                     | `timestamptz NOT NULL DEFAULT now()`                                  | Immutable (`UPDATE`/`DELETE` denied by trigger)                                 |

#### `donations` (Public Monetary Donations + Section 80G Receipts)

- Sequence: `CREATE SEQUENCE IF NOT EXISTS public.donation_receipt_seq START 1;`

| Column                      | Type & Constraints                                                           | Notes                                                                          |
| :-------------------------- | :--------------------------------------------------------------------------- | :----------------------------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                 |                                                                                |
| `user_id`                   | `uuid REFERENCES profiles(id) ON DELETE SET NULL`                            | Optional (null for anonymous public web donors)                                |
| `razorpay_order_id`         | `text NOT NULL UNIQUE`                                                       | Razorpay `order_...` ID                                                        |
| `razorpay_payment_id`       | `text UNIQUE`                                                                | Razorpay `pay_...` ID (populated on webhook capture)                           |
| `amount_paise`              | `integer NOT NULL CHECK (amount_paise >= 100 AND amount_paise <= 100000000)` | ₹1 to ₹10,00,000 in paise                                                      |
| `currency`                  | `text NOT NULL DEFAULT 'INR'`                                                |                                                                                |
| `status`                    | `donation_status NOT NULL DEFAULT 'created'`                                 | Synced strictly via verified Razorpay webhook                                  |
| `requires_80g`              | `boolean NOT NULL DEFAULT false`                                             | Whether donor requested Section 80G tax receipt                                |
| `donor_name`                | `text NOT NULL DEFAULT 'Anonymous Well-Wisher'`                              | Legal name required when `requires_80g = true`                                 |
| `donor_email`               | `text`                                                                       |                                                                                |
| `donor_phone`               | `text`                                                                       | E.164 normalized if provided                                                   |
| `donor_pan`                 | `text CHECK (donor_pan IS NULL OR donor_pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]{1}$')` | Uppercased Indian PAN; mandatory when `requires_80g = true`                    |
| `donor_address`             | `text`                                                                       | Postal address; mandatory when `requires_80g = true`                           |
| `receipt_number`            | `text UNIQUE`                                                                | Generated atomically on capture (`DF-80G-YYYY-NNNNNN` or `DF-DON-YYYY-NNNNNN`) |
| `receipt_issued_at`         | `timestamptz`                                                                |                                                                                |
| `captured_at`               | `timestamptz`                                                                |                                                                                |
| `failure_reason`            | `text`                                                                       |                                                                                |
| `notes`                     | `text`                                                                       |                                                                                |
| `raw_payload`               | `jsonb NOT NULL DEFAULT '{}'`                                                |                                                                                |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                         |                                                                                |

- **80G Check Constraint:**
  ```sql
  CONSTRAINT donations_80g_required_fields_chk CHECK (
    requires_80g = false OR (
      length(trim(donor_name)) >= 2
      AND donor_pan IS NOT NULL
      AND length(trim(donor_address)) >= 5
      AND (donor_email IS NOT NULL OR donor_phone IS NOT NULL)
    )
  )
  ```

---

### 3.5 Ambulance Bookings, Offers, Events & Fare Accountability

#### `bookings`

| Column                                                                        | Type & Constraints                                                                    | Notes                                                           |
| :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ | :-------------------------------------------------------------- |
| `id`                                                                          | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                          |                                                                 |
| `booking_code`                                                                | `text NOT NULL UNIQUE`                                                                | Human-readable short code (e.g., `DF-20261212-A4K2`)            |
| `user_id`                                                                     | `uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`                            | Passenger / requester                                           |
| `assigned_rider_id`                                                           | `uuid REFERENCES riders(id) ON DELETE RESTRICT`                                       | Null until accepted or admin-assigned                           |
| `status`                                                                      | `booking_status NOT NULL DEFAULT 'requested'`                                         | Enforced by state machine                                       |
| `dispatch_mode`                                                               | `text NOT NULL DEFAULT 'auto' CHECK (dispatch_mode IN ('auto', 'manual_admin'))`      |                                                                 |
| `payment_method`                                                              | `ride_payment_method NOT NULL DEFAULT 'cash'`                                         | `'cash'` or `'online'`                                          |
| `ride_payment_status`                                                         | `payment_status`                                                                      | Tracks Razorpay capture state for `'online'` rides              |
| `pickup_location`                                                             | `extensions.geography(Point, 4326) NOT NULL`                                          |                                                                 |
| `pickup_lat` / `pickup_lng`                                                   | `double precision NOT NULL`                                                           | Checked within `[-90,90]` / `[-180,180]`                        |
| `pickup_address`                                                              | `text NOT NULL`                                                                       |                                                                 |
| `pickup_landmark`                                                             | `text`                                                                                |                                                                 |
| `destination_location`                                                        | `extensions.geography(Point, 4326) NOT NULL`                                          |                                                                 |
| `destination_lat` / `destination_lng`                                         | `double precision NOT NULL`                                                           | Checked within `[-90,90]` / `[-180,180]`                        |
| `destination_address`                                                         | `text NOT NULL`                                                                       |                                                                 |
| `patient_name`                                                                | `text`                                                                                |                                                                 |
| `patient_phone`                                                               | `text`                                                                                |                                                                 |
| `emergency_notes`                                                             | `text`                                                                                |                                                                 |
| `current_wave`                                                                | `smallint NOT NULL DEFAULT 0 CHECK (current_wave >= 0)`                               |                                                                 |
| `estimated_distance_meters`                                                   | `integer NOT NULL DEFAULT 0 CHECK (estimated_distance_meters >= 0)`                   | PostGIS distance × `road_distance_multiplier`                   |
| `per_km_rate_paise_snapshot`                                                  | `integer NOT NULL DEFAULT 0 CHECK (per_km_rate_paise_snapshot >= 0)`                  | Snapshot of `service_settings.per_km_rate_paise` at booking     |
| `base_fare_paise_snapshot`                                                    | `integer NOT NULL DEFAULT 0 CHECK (base_fare_paise_snapshot >= 0)`                    | Snapshot of `service_settings.base_fare_paise` at booking       |
| `estimated_fare_paise`                                                        | `integer NOT NULL DEFAULT 0 CHECK (estimated_fare_paise >= 0)`                        | Server-calculated initial estimate                              |
| `agreed_fare_paise`                                                           | `integer CHECK (agreed_fare_paise IS NULL OR agreed_fare_paise >= 0)`                 | Initialized to `estimated_fare_paise`; updated on fare approval |
| `commission_rate_bps_snapshot`                                                | `integer NOT NULL DEFAULT 0 CHECK (commission_rate_bps_snapshot BETWEEN 0 AND 5000)`  | Snapshot of NGO commission % in basis points                    |
| `commission_amount_paise`                                                     | `integer NOT NULL DEFAULT 0 CHECK (commission_amount_paise >= 0)`                     | Computed NGO commission for this ride                           |
| `commission_settled`                                                          | `boolean NOT NULL DEFAULT false`                                                      | `true` on online capture or after rider settles cash dues       |
| `rider_reported_fare_paise`                                                   | `integer CHECK (rider_reported_fare_paise IS NULL OR rider_reported_fare_paise >= 0)` | Reported by rider at completion                                 |
| `user_confirmed_fare_paise`                                                   | `integer CHECK (user_confirmed_fare_paise IS NULL OR user_confirmed_fare_paise >= 0)` | Confirmed by user at/after completion                           |
| `fare_mismatch`                                                               | `boolean NOT NULL DEFAULT false`                                                      | Auto-set true on discrepancy                                    |
| `fare_dispute_status`                                                         | `fare_dispute_status NOT NULL DEFAULT 'none'`                                         |                                                                 |
| `fare_dispute_notes`                                                          | `text`                                                                                |                                                                 |
| `fare_dispute_resolved_by`                                                    | `uuid REFERENCES profiles(id)`                                                        |                                                                 |
| `fare_dispute_resolved_at`                                                    | `timestamptz`                                                                         |                                                                 |
| `accepted_at` / `arrived_at` / `started_at` / `completed_at` / `cancelled_at` | `timestamptz`                                                                         | Managed by state machine trigger                                |
| `cancellation_reason`                                                         | `text`                                                                                |                                                                 |
| `cancelled_by`                                                                | `uuid REFERENCES profiles(id)`                                                        |                                                                 |
| `created_at` / `updated_at`                                                   | `timestamptz NOT NULL DEFAULT now()`                                                  |                                                                 |

- **Critical Concurrency & Integrity Constraints on `bookings`:**
  - `idx_bookings_one_active_per_rider`: `UNIQUE (assigned_rider_id) WHERE assigned_rider_id IS NOT NULL AND status IN ('accepted', 'arrived_at_pickup', 'in_progress')`.
  - `idx_bookings_one_active_per_user`: `UNIQUE (user_id) WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')`.
  - Operational indexes on `(status, created_at DESC)`, `(user_id, created_at DESC)`, `(assigned_rider_id, created_at DESC)`, `(fare_dispute_status) WHERE fare_mismatch = true`.

- **Enforced Booking State Transition Matrix:**

| From State                            | Allowed Next States                                                                                                                                                                | Actor(s)                      |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------- |
| `requested`                           | `offering`, `accepted` (manual admin), `no_rider_available`, `cancelled_by_user`, `cancelled_by_admin`                                                                             | System / User / Admin         |
| `offering`                            | `accepted`, `no_rider_available`, `cancelled_by_user`, `cancelled_by_admin`, `expired`                                                                                             | Rider / System / User / Admin |
| `no_rider_available`                  | `offering` (retry/manual re-dispatch), `accepted` (manual admin), `cancelled_by_user`, `cancelled_by_admin`, `expired`                                                             | User / Admin                  |
| `accepted`                            | `arrived_at_pickup`, `offering` (admin reassignment to pool), `accepted` (admin direct reassignment to new rider), `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin` | Rider / User / Admin          |
| `arrived_at_pickup`                   | `in_progress`, `accepted` (admin direct reassignment), `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin`                                                             | Rider / User / Admin          |
| `in_progress`                         | `completed`, `cancelled_by_admin` (exceptional intervention only)                                                                                                                  | Rider / Admin                 |
| `completed`, `cancelled_*`, `expired` | _(Terminal — no further status transitions)_                                                                                                                                       | None                          |

#### `booking_offers`, `booking_events`, `fare_change_requests`

- `booking_offers`: `id`, `booking_id`, `rider_id`, `wave_number`, `distance_meters`, `status`, `expires_at`, `responded_at`, `rejection_reason`, `created_at`, `updated_at`; `UNIQUE (booking_id, rider_id)`.
- `booking_events`: `id`, `booking_id`, `event_type`, `from_status`, `to_status`, `actor_id`, `actor_role`, `metadata`, `created_at`.
- `fare_change_requests`: `id`, `booking_id`, `requested_by_rider_id`, `previous_fare_paise`, `proposed_fare_paise`, `reason`, `status`, `responded_by_user_id`, `responded_at`, `created_at`, `updated_at`; partial unique index `idx_fare_change_one_pending_per_booking`.

---

### 3.6 Feedback & Complaints (`ride_feedback`, `complaints`)

- `ride_feedback`: `id`, `booking_id UNIQUE`, `user_id`, `rider_id`, `rating (1..5)`, `comment`, `created_at`.
- `complaints`: `id`, `booking_id`, `reporter_user_id`, `against_rider_id`, `category`, `description`, `status`, `resolution_notes`, `resolved_by`, `resolved_at`, `created_at`, `updated_at`.

---

### 3.7 Blood Donation & Public Enquiries (`blood_donors`, `blood_requests`, `contact_enquiries`)

- `blood_donors`: `id`, `user_id`, `full_name`, `phone`, `email`, `blood_group`, `age (18..65)`, `city_area`, `last_donated_on`, `is_available`, `is_verified`, `notes`, `created_at`, `updated_at`.
- `blood_requests`: `id`, `user_id`, `requester_name`, `requester_phone`, `patient_name`, `blood_group`, `units_required (1..20)`, `urgency`, `hospital_name`, `hospital_address`, `needed_by`, `status`, `admin_notes`, `handled_by`, `broadcast_sent_at`, `notified_users_count`, `created_at`, `updated_at`.
- `contact_enquiries`: `id`, `full_name`, `phone`, `email`, `subject`, `message`, `status`, `handled_by`, `created_at`, `updated_at` (`CHECK (phone IS NOT NULL OR email IS NOT NULL)`).

---

### 3.8 Notifications, Platform Config & Reliability Tables

- `device_tokens`: `id`, `user_id`, `fcm_token UNIQUE`, `platform`, `device_id`, `is_active`, `last_seen_at`, `created_at`, `updated_at`.
- `notifications`: `id`, `user_id`, `type`, `title`, `body`, `data`, `read_at`, `fcm_status`, `fcm_error`, `sms_status`, `sms_error`, `sms_provider_message_id`, `created_at`.

#### `service_settings` (Singleton Row `id = 1`)

| Column                                  | Type & Constraints                                                               | Notes                                                             |
| :-------------------------------------- | :------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| `id`                                    | `smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1)`                                  | Enforces single configuration row                                 |
| `city_name`                             | `text NOT NULL`                                                                  | Operating city name                                               |
| `service_center`                        | `extensions.geography(Point, 4326) NOT NULL`                                     | City center fallback boundary                                     |
| `service_radius_meters`                 | `integer NOT NULL DEFAULT 25000 CHECK (service_radius_meters > 0)`               | Max operating radius                                              |
| `service_polygon`                       | `extensions.geography(Polygon, 4326)`                                            | Optional exact city boundary polygon                              |
| `initial_matching_radius_meters`        | `integer NOT NULL DEFAULT 5000`                                                  | Wave 1 matching radius                                            |
| `max_matching_radius_meters`            | `integer NOT NULL DEFAULT 15000`                                                 | Expanded wave radius                                              |
| `offer_batch_size`                      | `smallint NOT NULL DEFAULT 3 CHECK (offer_batch_size BETWEEN 1 AND 20)`          | Riders notified per wave                                          |
| `max_offer_waves`                       | `smallint NOT NULL DEFAULT 3 CHECK (max_offer_waves BETWEEN 1 AND 10)`           | Escalation waves before fallback                                  |
| `offer_timeout_seconds`                 | `integer NOT NULL DEFAULT 45 CHECK (offer_timeout_seconds BETWEEN 15 AND 300)`   | Per-wave timeout                                                  |
| `location_stale_seconds`                | `integer NOT NULL DEFAULT 60 CHECK (location_stale_seconds BETWEEN 20 AND 300)`  | Freshness cutoff                                                  |
| `idle_location_interval_seconds`        | `integer NOT NULL DEFAULT 20`                                                    | Mobile idle ping interval                                         |
| `active_ride_location_interval_seconds` | `integer NOT NULL DEFAULT 10`                                                    | Mobile active-ride ping interval                                  |
| `emergency_phone`                       | `text NOT NULL`                                                                  | NGO emergency fallback helpline                                   |
| `commission_rate_bps`                   | `integer NOT NULL DEFAULT 200 CHECK (commission_rate_bps BETWEEN 0 AND 5000)`    | NGO cut per ride in basis points (`200` = 2%, `300` = 3%)         |
| `max_unpaid_cash_rides`                 | `smallint NOT NULL DEFAULT 5 CHECK (max_unpaid_cash_rides BETWEEN 1 AND 100)`    | Max unpaid cash rides before rider is blocked from new rides      |
| `per_km_rate_paise`                     | `integer NOT NULL DEFAULT 1000 CHECK (per_km_rate_paise >= 0)`                   | Admin-set fare per km in paise (`1000` = ₹10/km)                  |
| `base_fare_paise`                       | `integer NOT NULL DEFAULT 0 CHECK (base_fare_paise >= 0)`                        | Optional fixed pickup/base fare in paise                          |
| `minimum_fare_paise`                    | `integer NOT NULL DEFAULT 0 CHECK (minimum_fare_paise >= 0)`                     | Optional floor fare in paise                                      |
| `road_distance_multiplier`              | `real NOT NULL DEFAULT 1.0 CHECK (road_distance_multiplier BETWEEN 1.0 AND 3.0)` | Multiplier on PostGIS distance (`1.0` = exact spherical distance) |
| `donation_preset_amounts_paise`         | `integer[] NOT NULL DEFAULT ARRAY[50000, 100000, 250000, 500000]`                | Preset donation buttons (₹500, ₹1,000, ₹2,500, ₹5,000)            |
| `ngo_80g_registration_number`           | `text`                                                                           | Printed on 80G receipts                                           |
| `ngo_pan`                               | `text`                                                                           | NGO PAN printed on 80G receipts                                   |
| `auto_broadcast_blood_requests`         | `boolean NOT NULL DEFAULT true`                                                  | Toggles instant vs admin-approved emergency SMS+push broadcast    |
| `updated_by`                            | `uuid REFERENCES profiles(id)`                                                   |                                                                   |
| `updated_at`                            | `timestamptz NOT NULL DEFAULT now()`                                             |                                                                   |

- `audit_logs` (immutable), `webhook_events` (`UNIQUE (provider, event_id)`), `idempotency_keys` (`UNIQUE (actor_id, scope, idempotency_key)`), `rate_limits` (`PK (bucket_key, window_start)`).

---

## 4. Row Level Security (RLS) & Access Control Matrix

**Global Mandate:** `ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;` is mandatory on **100% of tables in `public`**.

### 4.1 Non-Recursive RLS Helper Functions (`STABLE SECURITY DEFINER`)

- `auth_is_active_user() -> boolean`
- `auth_is_admin() -> boolean`
- `auth_current_rider_id() -> uuid`
- `auth_is_approved_rider() -> boolean`
- `auth_can_view_rider_location(target_rider_id uuid) -> boolean`

### 4.2 Table Ownership & Policy Matrix

| Table                                               | `anon`                                 | Authenticated `user` (active)                                                                                                                                                                 | Approved `rider` (active)                                          | `admin` (active)                      | Notes                                                |
| :-------------------------------------------------- | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- | :------------------------------------ | :--------------------------------------------------- |
| `profiles`                                          | Deny                                   | `SELECT`/`UPDATE` own safe cols (`full_name`, `avatar_url`, `blood_alert_opt_in`)                                                                                                             | Same as `user`                                                     | `SELECT` all; mutations via admin RPC | Protected cols guarded by trigger                    |
| `rider_applications`                                | Deny (via Edge Function)               | `SELECT`/`INSERT` own (`user_id = auth.uid()`)                                                                                                                                                | Same as `user`                                                     | `SELECT` all; review via admin RPC    |                                                      |
| `riders`                                            | Deny                                   | `SELECT` own row                                                                                                                                                                              | `SELECT` own; safe edits via RPC (`update_my_rider_profile`)       | `SELECT` all; mutations via admin RPC | Approval & commission dues cols guarded              |
| `rider_documents`                                   | Deny                                   | `SELECT`/`INSERT` own docs                                                                                                                                                                    | `SELECT`/`INSERT` own docs                                         | `SELECT` all; verify via admin RPC    | Private storage bucket                               |
| `rider_locations`                                   | Deny                                   | `SELECT` ONLY when `auth_can_view_rider_location(rider_id)` is true                                                                                                                           | `SELECT` own; `UPSERT` via RPC                                     | `SELECT` all                          | Zero visibility once ride ends                       |
| `ride_payments`                                     | Deny                                   | `SELECT` own (`user_id = auth.uid()`)                                                                                                                                                         | `SELECT` for assigned rides (`rider_id = auth_current_rider_id()`) | `SELECT` all                          | Writes strictly `service_role` / webhook             |
| `rider_commission_settlements`                      | Deny                                   | Deny                                                                                                                                                                                          | `SELECT` own (`rider_id = auth_current_rider_id()`)                | `SELECT` all                          | Writes strictly `service_role` / webhook / admin RPC |
| `rider_commission_ledger`                           | Deny                                   | Deny                                                                                                                                                                                          | `SELECT` own (`rider_id = auth_current_rider_id()`)                | `SELECT` all                          | Immutable append-only via backend RPCs               |
| `donations`                                         | Deny (via Edge Function / receipt RPC) | `SELECT` own (`user_id = auth.uid()`)                                                                                                                                                         | Same as `user`                                                     | `SELECT` all                          | Writes strictly `service_role` / webhook             |
| `bookings`                                          | Deny                                   | `SELECT` own; create/cancel via RPC                                                                                                                                                           | `SELECT` assigned bookings; status updates via RPC                 | `SELECT` all; dispatch/cancel via RPC | Status changes guarded by state machine              |
| `booking_offers`                                    | Deny                                   | `SELECT` offers for own bookings                                                                                                                                                              | `SELECT` own offers; accept/reject via RPC                         | `SELECT` all                          |                                                      |
| `booking_events`                                    | Deny                                   | `SELECT` for own bookings                                                                                                                                                                     | `SELECT` for assigned bookings                                     | `SELECT` all                          |                                                      |
| `fare_change_requests`                              | Deny                                   | `SELECT` for own bookings; respond via RPC                                                                                                                                                    | `SELECT` for assigned bookings; create via RPC                     | `SELECT` all                          |                                                      |
| `ride_feedback` / `complaints`                      | Deny                                   | `SELECT`/`INSERT` own                                                                                                                                                                         | `SELECT` relevant own/ride rows                                    | `SELECT` all; resolve via admin RPC   |                                                      |
| `blood_donors` / `blood_requests`                   | Deny (via Edge Function)               | `SELECT` (and donor `UPDATE`) own linked rows                                                                                                                                                 | Same as `user`                                                     | Full `SELECT`/manage via RPC          | Protects donor/patient PII                           |
| `contact_enquiries`                                 | Deny (via Edge Function)               | Deny                                                                                                                                                                                          | Deny                                                               | `SELECT`/manage via admin RPC         |                                                      |
| `device_tokens` / `notifications`                   | Deny                                   | Manage own tokens; read/mark-read own notifications                                                                                                                                           | Same as `user`                                                     | Read own notifications                |                                                      |
| `service_settings`                                  | Safe view `public_service_settings`    | Read `public_service_settings` (`city_name`, `emergency_phone`, `per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`, `donation_preset_amounts_paise`, `ngo_80g_registration_number`) | Read operational & commission settings                             | Read all; update via admin RPC        |                                                      |
| `audit_logs`                                        | Deny                                   | Deny                                                                                                                                                                                          | Deny                                                               | `SELECT` only                         | Immutable                                            |
| `webhook_events`, `idempotency_keys`, `rate_limits` | Deny                                   | Deny                                                                                                                                                                                          | Deny                                                               | Deny (`service_role` only)            | Internal infrastructure tables                       |

---

## 5. Supabase Storage Security Design

| Bucket Name       | Visibility                     | Size Limit | Allowed MIME Types                                         | Path Convention                             | Access Policy                                                                                        |
| :---------------- | :----------------------------- | :--------- | :--------------------------------------------------------- | :------------------------------------------ | :--------------------------------------------------------------------------------------------------- |
| `rider-documents` | **Private** (`public = false`) | 5 MB       | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` | `{auth.uid()}/{document_type}/{uuid}.{ext}` | Owner `INSERT`/`SELECT` on `foldername(name)[1] = auth.uid()::text`; `auth_is_admin()` `SELECT` all. |
| `avatars`         | Private / Authenticated Read   | 2 MB       | `image/jpeg`, `image/png`, `image/webp`                    | `{auth.uid()}/{uuid}.{ext}`                 | Owner `INSERT`/`UPDATE`/`DELETE` own folder; authenticated `SELECT`.                                 |

---

## 6. Realtime Publication & Location Privacy

- Enabled Realtime streams (RLS-governed): `bookings`, `booking_offers`, `fare_change_requests`, `rider_locations`.
- Users can ONLY view/subscribe to `rider_locations` while their booking assigned to that rider is active (`accepted`, `arrived_at_pickup`, `in_progress`).
