# Dhairya Foundation — Database Design & Security Specification

> **Document Status:** Approved Baseline (Source of Truth)  
> **Database Engine:** PostgreSQL 15+ (Supabase Managed) with `postgis`, `pgcrypto`, `pg_cron`  
> **Schema Policy:** Forward-only timestamped SQL migrations in `supabase/migrations/`. Never edit schemas manually via dashboard.

---

## 1. Global Database Conventions

### 1.1 Extensions & Schemas

- Install Supabase extensions in the `extensions` schema (Supabase standard):
  - `postgis` (`extensions.geography`, `extensions.ST_DWithin`, `extensions.ST_Distance`, `extensions.ST_SetSRID`, `extensions.ST_MakePoint`)
  - `pgcrypto` (`gen_random_uuid()`)
  - `pg_cron` (in `pg_catalog` / `cron` schema for scheduled offer expiry)
- All application tables live in the `public` schema.
- Every `SECURITY DEFINER` function MUST explicitly declare `SET search_path = public, extensions, pg_temp;` to prevent search-path hijacking.

### 1.2 Naming, Types & Money Standards

- **Identifiers:** `snake_case`, plural table names (`profiles`, `riders`, `bookings`), singular column names.
- **Primary Keys:** `uuid DEFAULT gen_random_uuid() PRIMARY KEY` (except `profiles.id` referencing `auth.users(id)`, `rider_locations.rider_id` referencing `riders(id)`, and `service_settings.id` singleton integer `1`).
- **Timestamps:** Always `timestamptz` (UTC). Every mutable entity includes `created_at timestamptz NOT NULL DEFAULT now()` and `updated_at timestamptz NOT NULL DEFAULT now()` maintained by a shared `set_updated_at()` trigger.
- **Currency / Monetary Values:** Stored strictly as non-negative integer **paise** (`bigint` or `integer CHECK (col >= 0)`, where `100` paise = ₹1 INR). Applies uniformly to both ambulance fares and Razorpay subscription payments to eliminate floating-point rounding drift.
- **Phone Numbers:** Normalized E.164 strings (e.g., `+919876543210`).
- **Geospatial Columns:** `extensions.geography(Point, 4326)` for point locations (meters-accurate spherical calculations) and `extensions.geography(Polygon, 4326)` for optional city service boundaries. Always construct points as `(longitude, latitude)` (`ST_MakePoint(lng, lat)`).

---

## 2. Custom PostgreSQL Enums

| Enum Name                      | Allowed Values                                                                                                                                                                         | Used In                                                    |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------- |
| `user_role`                    | `user`, `admin`                                                                                                                                                                        | `profiles.role`                                            |
| `account_status`               | `active`, `suspended`, `deactivated`                                                                                                                                                   | `profiles.account_status`                                  |
| `rider_approval_status`        | `pending`, `approved`, `rejected`, `suspended`                                                                                                                                         | `riders.approval_status`, `rider_applications.status`      |
| `rider_document_type`          | `driving_license`, `aadhaar_or_id`, `vehicle_rc`, `vehicle_insurance`, `ambulance_permit`, `profile_photo`                                                                             | `rider_documents.document_type`                            |
| `document_verification_status` | `pending`, `verified`, `rejected`                                                                                                                                                      | `rider_documents.verification_status`                      |
| `subscription_status`          | `none`, `created`, `authenticated`, `active`, `pending`, `halted`, `cancelled`, `completed`, `expired`                                                                                 | `riders.subscription_status`, `rider_subscriptions.status` |
| `payment_status`               | `created`, `authorized`, `captured`, `failed`, `refunded`                                                                                                                              | `subscription_payments.status`                             |
| `booking_status`               | `requested`, `offering`, `accepted`, `arrived_at_pickup`, `in_progress`, `completed`, `no_rider_available`, `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin`, `expired` | `bookings.status`                                          |
| `offer_status`                 | `pending`, `accepted`, `rejected`, `expired`, `superseded`                                                                                                                             | `booking_offers.status`                                    |
| `fare_change_status`           | `pending`, `approved`, `rejected`, `expired`                                                                                                                                           | `fare_change_requests.status`                              |
| `fare_dispute_status`          | `none`, `flagged`, `under_review`, `resolved`                                                                                                                                          | `bookings.fare_dispute_status`                             |
| `blood_group`                  | `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`                                                                                                                                       | `blood_donors.blood_group`, `blood_requests.blood_group`   |
| `blood_request_urgency`        | `normal`, `urgent`, `critical`                                                                                                                                                         | `blood_requests.urgency`                                   |
| `blood_request_status`         | `open`, `in_progress`, `fulfilled`, `cancelled`, `expired`                                                                                                                             | `blood_requests.status`                                    |
| `complaint_status`             | `open`, `in_review`, `resolved`, `dismissed`                                                                                                                                           | `complaints.status`                                        |
| `device_platform`              | `android`, `ios`, `web`                                                                                                                                                                | `device_tokens.platform`                                   |
| `notification_delivery_status` | `pending`, `sent`, `partial`, `failed`, `skipped`                                                                                                                                      | `notifications.fcm_status`                                 |

---

## 3. Core Tables & Schema Specification

### 3.1 Identity & Access (`profiles`)

Maps 1:1 with `auth.users`. Auto-created via `AFTER INSERT ON auth.users` trigger (`handle_new_user()`).

| Column                      | Type & Constraints                                             | Notes                                                   |
| :-------------------------- | :------------------------------------------------------------- | :------------------------------------------------------ |
| `id`                        | `uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Matches Supabase Auth UID                               |
| `full_name`                 | `text NOT NULL DEFAULT ''`                                     | Editable by user                                        |
| `email`                     | `text UNIQUE`                                                  | Lowercased/trimmed mirror from Auth                     |
| `phone`                     | `text UNIQUE`                                                  | E.164 mirror from Auth                                  |
| `avatar_url`                | `text`                                                         | Optional profile photo                                  |
| `role`                      | `user_role NOT NULL DEFAULT 'user'`                            | **Protected:** Only service role / admin RPC may change |
| `account_status`            | `account_status NOT NULL DEFAULT 'active'`                     | **Protected:** Controls platform access                 |
| `status_reason`             | `text`                                                         | Admin reason for suspension/deactivation                |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                           | Auto-maintained                                         |

- **Column Protection Trigger (`guard_profile_protected_columns`):** `BEFORE UPDATE ON profiles` rejects any update modifying `role`, `account_status`, or `status_reason` unless executed by `service_role` or via an authorized admin RPC (`current_setting('app.bypass_column_guard', true) = 'on'`).

---

### 3.2 Rider Onboarding, Profiles & Documents

#### `rider_applications`

Supports both **unauthenticated public website applications** (`user_id IS NULL`) and **in-app mobile applications** (`user_id IS NOT NULL`).

| Column                      | Type & Constraints                                                  | Notes                                                                    |
| :-------------------------- | :------------------------------------------------------------------ | :----------------------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                        |                                                                          |
| `user_id`                   | `uuid REFERENCES profiles(id) ON DELETE SET NULL`                   | Null if submitted anonymously on public web                              |
| `full_name`                 | `text NOT NULL`                                                     |                                                                          |
| `phone`                     | `text NOT NULL`                                                     | E.164 normalized                                                         |
| `email`                     | `text`                                                              | Optional on public form                                                  |
| `city_area`                 | `text NOT NULL`                                                     | Locality within operating city                                           |
| `vehicle_number`            | `text NOT NULL`                                                     | Uppercased vehicle registration                                          |
| `vehicle_type`              | `text NOT NULL`                                                     | e.g., `basic_life_support`, `advanced_life_support`, `patient_transport` |
| `driving_license_number`    | `text NOT NULL`                                                     |                                                                          |
| `experience_years`          | `smallint CHECK (experience_years >= 0 AND experience_years <= 60)` |                                                                          |
| `notes`                     | `text`                                                              | Applicant remarks                                                        |
| `status`                    | `rider_approval_status NOT NULL DEFAULT 'pending'`                  |                                                                          |
| `reviewed_by`               | `uuid REFERENCES profiles(id)`                                      | Admin actor                                                              |
| `reviewed_at`               | `timestamptz`                                                       |                                                                          |
| `rejection_reason`          | `text`                                                              | Required when status = `rejected`                                        |
| `source`                    | `text NOT NULL CHECK (source IN ('public_web', 'mobile_app'))`      | Origin tracking                                                          |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                |                                                                          |

#### `riders`

Active operational rider entity linked 1:1 to a registered `profiles` record. Created when a user applies via mobile app or when an admin links/approves a public application to a user account.

| Column                      | Type & Constraints                                                | Notes                                                      |
| :-------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                      |                                                            |
| `user_id`                   | `uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE RESTRICT` | One rider profile per user                                 |
| `application_id`            | `uuid REFERENCES rider_applications(id)`                          | Source application link                                    |
| `approval_status`           | `rider_approval_status NOT NULL DEFAULT 'pending'`                | **Protected:** Admin/service only                          |
| `approved_by`               | `uuid REFERENCES profiles(id)`                                    |                                                            |
| `approved_at`               | `timestamptz`                                                     |                                                            |
| `suspension_reason`         | `text`                                                            |                                                            |
| `vehicle_number`            | `text NOT NULL`                                                   |                                                            |
| `vehicle_type`              | `text NOT NULL`                                                   |                                                            |
| `vehicle_model`             | `text`                                                            |                                                            |
| `driving_license_number`    | `text NOT NULL`                                                   |                                                            |
| `emergency_contact_phone`   | `text`                                                            |                                                            |
| `is_online`                 | `boolean NOT NULL DEFAULT false`                                  | Can only be set `true` when approved + active subscription |
| `last_online_at`            | `timestamptz`                                                     |                                                            |
| `subscription_status`       | `subscription_status NOT NULL DEFAULT 'none'`                     | **Protected:** Synced from `rider_subscriptions`           |
| `subscription_valid_until`  | `timestamptz`                                                     | **Protected:** Fast eligibility check cache                |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                              |                                                            |

- **Column Protection Trigger (`guard_rider_protected_columns`):** Prevents riders from self-editing `approval_status`, `approved_by`, `approved_at`, `subscription_status`, or `subscription_valid_until`.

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

Strictly **one row per rider** updated via `UPSERT`. No append-only GPS trail table in v1.

| Column            | Type & Constraints                                                  | Notes                                     |
| :---------------- | :------------------------------------------------------------------ | :---------------------------------------- |
| `rider_id`        | `uuid PRIMARY KEY REFERENCES riders(id) ON DELETE CASCADE`          | Enforces single row per rider             |
| `location`        | `extensions.geography(Point, 4326) NOT NULL`                        | PostGIS spherical point                   |
| `latitude`        | `double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90)`     | Convenience scalar synced with `location` |
| `longitude`       | `double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180)`  | Convenience scalar synced with `location` |
| `heading`         | `real CHECK (heading IS NULL OR (heading >= 0 AND heading <= 360))` | Degrees                                   |
| `speed_mps`       | `real CHECK (speed_mps IS NULL OR speed_mps >= 0)`                  | Meters/second                             |
| `accuracy_meters` | `real CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0)`      | GPS accuracy                              |
| `updated_at`      | `timestamptz NOT NULL DEFAULT now()`                                | Freshness clock (stale after 45–60s)      |

- **Indexes:**
  - `CREATE INDEX idx_rider_locations_gist ON rider_locations USING GIST (location);`
  - `CREATE INDEX idx_rider_locations_updated_at ON rider_locations (updated_at DESC);`

---

### 3.4 Rider Subscriptions & Payments (Razorpay)

#### `rider_subscriptions`

| Column                      | Type & Constraints                                       | Notes                                              |
| :-------------------------- | :------------------------------------------------------- | :------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`             |                                                    |
| `rider_id`                  | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT` |                                                    |
| `razorpay_subscription_id`  | `text NOT NULL UNIQUE`                                   | Razorpay `sub_...` ID                              |
| `razorpay_plan_id`          | `text NOT NULL`                                          | Razorpay `plan_...` ID                             |
| `razorpay_customer_id`      | `text`                                                   | Optional `cust_...` ID                             |
| `status`                    | `subscription_status NOT NULL DEFAULT 'created'`         | Synced strictly via verified webhooks / server API |
| `amount_paise`              | `integer NOT NULL CHECK (amount_paise > 0)`              | Monthly subscription fee in paise                  |
| `currency`                  | `text NOT NULL DEFAULT 'INR'`                            |                                                    |
| `current_period_start`      | `timestamptz`                                            |                                                    |
| `current_period_end`        | `timestamptz`                                            | Determines eligibility expiry                      |
| `cancelled_at`              | `timestamptz`                                            |                                                    |
| `ended_at`                  | `timestamptz`                                            |                                                    |
| `short_url`                 | `text`                                                   | Razorpay hosted checkout link if used              |
| `metadata`                  | `jsonb NOT NULL DEFAULT '{}'`                            |                                                    |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                     |                                                    |

- **Partial Unique Index:** At most one active/created/authenticated/pending subscription per rider at a time:
  ```sql
  CREATE UNIQUE INDEX idx_rider_subscriptions_one_open
    ON rider_subscriptions (rider_id)
    WHERE status IN ('created', 'authenticated', 'active', 'pending');
  ```

#### `subscription_payments`

| Column                      | Type & Constraints                                                    | Notes                                             |
| :-------------------------- | :-------------------------------------------------------------------- | :------------------------------------------------ |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                          |                                                   |
| `subscription_id`           | `uuid NOT NULL REFERENCES rider_subscriptions(id) ON DELETE RESTRICT` |                                                   |
| `rider_id`                  | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT`              | Denormalized for fast rider/admin history queries |
| `razorpay_payment_id`       | `text UNIQUE`                                                         | Razorpay `pay_...` ID                             |
| `razorpay_invoice_id`       | `text`                                                                | Razorpay `inv_...` ID                             |
| `amount_paise`              | `integer NOT NULL CHECK (amount_paise >= 0)`                          |                                                   |
| `currency`                  | `text NOT NULL DEFAULT 'INR'`                                         |                                                   |
| `status`                    | `payment_status NOT NULL`                                             |                                                   |
| `failure_reason`            | `text`                                                                | Captured on `payment.failed`                      |
| `paid_at`                   | `timestamptz`                                                         |                                                   |
| `raw_payload`               | `jsonb NOT NULL DEFAULT '{}'`                                         | Sanitized event subset for reconciliation         |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                  |                                                   |

---

### 3.5 Ambulance Bookings, Offers, Events & Fare Accountability

#### `bookings`

| Column                                | Type & Constraints                                                                    | Notes                                                |
| :------------------------------------ | :------------------------------------------------------------------------------------ | :--------------------------------------------------- |
| `id`                                  | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                          |                                                      |
| `booking_code`                        | `text NOT NULL UNIQUE`                                                                | Human-readable short code (e.g., `DF-20261203-A4K2`) |
| `user_id`                             | `uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`                            | Passenger / requester                                |
| `assigned_rider_id`                   | `uuid REFERENCES riders(id) ON DELETE RESTRICT`                                       | Null until accepted or admin-assigned                |
| `status`                              | `booking_status NOT NULL DEFAULT 'requested'`                                         | Enforced by state machine                            |
| `dispatch_mode`                       | `text NOT NULL DEFAULT 'auto' CHECK (dispatch_mode IN ('auto', 'manual_admin'))`      |                                                      |
| `pickup_location`                     | `extensions.geography(Point, 4326) NOT NULL`                                          |                                                      |
| `pickup_lat` / `pickup_lng`           | `double precision NOT NULL`                                                           | Checked within `[-90,90]` / `[-180,180]`             |
| `pickup_address`                      | `text NOT NULL`                                                                       |                                                      |
| `pickup_landmark`                     | `text`                                                                                |                                                      |
| `destination_location`                | `extensions.geography(Point, 4326) NOT NULL`                                          |                                                      |
| `destination_lat` / `destination_lng` | `double precision NOT NULL`                                                           | Checked within `[-90,90]` / `[-180,180]`             |
| `destination_address`                 | `text NOT NULL`                                                                       |                                                      |
| `patient_name`                        | `text`                                                                                | Optional if booking for another person               |
| `patient_phone`                       | `text`                                                                                | Optional contact phone                               |
| `emergency_notes`                     | `text`                                                                                |                                                      |
| `current_wave`                        | `smallint NOT NULL DEFAULT 0 CHECK (current_wave >= 0)`                               | Current automated dispatch wave                      |
| `agreed_fare_paise`                   | `integer CHECK (agreed_fare_paise IS NULL OR agreed_fare_paise >= 0)`                 | Current approved fare                                |
| `rider_reported_fare_paise`           | `integer CHECK (rider_reported_fare_paise IS NULL OR rider_reported_fare_paise >= 0)` | Reported by rider at completion                      |
| `user_confirmed_fare_paise`           | `integer CHECK (user_confirmed_fare_paise IS NULL OR user_confirmed_fare_paise >= 0)` | Confirmed by user at/after completion                |
| `fare_mismatch`                       | `boolean NOT NULL DEFAULT false`                                                      | Auto-set true on discrepancy                         |
| `fare_dispute_status`                 | `fare_dispute_status NOT NULL DEFAULT 'none'`                                         | Admin review workflow                                |
| `fare_dispute_notes`                  | `text`                                                                                | Admin resolution notes                               |
| `fare_dispute_resolved_by`            | `uuid REFERENCES profiles(id)`                                                        |                                                      |
| `fare_dispute_resolved_at`            | `timestamptz`                                                                         |                                                      |
| `accepted_at`                         | `timestamptz`                                                                         |                                                      |
| `arrived_at`                          | `timestamptz`                                                                         |                                                      |
| `started_at`                          | `timestamptz`                                                                         |                                                      |
| `completed_at`                        | `timestamptz`                                                                         |                                                      |
| `cancelled_at`                        | `timestamptz`                                                                         |                                                      |
| `cancellation_reason`                 | `text`                                                                                |                                                      |
| `cancelled_by`                        | `uuid REFERENCES profiles(id)`                                                        |                                                      |
| `created_at` / `updated_at`           | `timestamptz NOT NULL DEFAULT now()`                                                  |                                                      |

- **Critical Concurrency & Integrity Constraints on `bookings`:**

  ```sql
  -- A rider can NEVER hold more than one active ride simultaneously
  CREATE UNIQUE INDEX idx_bookings_one_active_per_rider
    ON bookings (assigned_rider_id)
    WHERE assigned_rider_id IS NOT NULL
      AND status IN ('accepted', 'arrived_at_pickup', 'in_progress');

  -- Prevent accidental duplicate active bookings by the same user
  CREATE UNIQUE INDEX idx_bookings_one_active_per_user
    ON bookings (user_id)
    WHERE status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress');

  -- Operational query indexes
  CREATE INDEX idx_bookings_status_created ON bookings (status, created_at DESC);
  CREATE INDEX idx_bookings_user_created ON bookings (user_id, created_at DESC);
  CREATE INDEX idx_bookings_rider_created ON bookings (assigned_rider_id, created_at DESC);
  CREATE INDEX idx_bookings_fare_dispute ON bookings (fare_dispute_status) WHERE fare_mismatch = true;
  ```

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

#### `booking_offers`

| Column                      | Type & Constraints                                        | Notes                               |
| :-------------------------- | :-------------------------------------------------------- | :---------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`              |                                     |
| `booking_id`                | `uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE` |                                     |
| `rider_id`                  | `uuid NOT NULL REFERENCES riders(id) ON DELETE CASCADE`   |                                     |
| `wave_number`               | `smallint NOT NULL DEFAULT 1 CHECK (wave_number >= 1)`    |                                     |
| `distance_meters`           | `double precision NOT NULL CHECK (distance_meters >= 0)`  | Snapshot at offer creation          |
| `status`                    | `offer_status NOT NULL DEFAULT 'pending'`                 |                                     |
| `expires_at`                | `timestamptz NOT NULL`                                    | Checked on acceptance & cron expiry |
| `responded_at`              | `timestamptz`                                             |                                     |
| `rejection_reason`          | `text`                                                    |                                     |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                      |                                     |

- **Constraints & Indexes:**
  - `UNIQUE (booking_id, rider_id)` — prevents re-offering the same booking to a rider who already received/rejected it.
  - `CREATE INDEX idx_booking_offers_pending_expiry ON booking_offers (expires_at) WHERE status = 'pending';`
  - `CREATE INDEX idx_booking_offers_rider_pending ON booking_offers (rider_id, created_at DESC) WHERE status = 'pending';`

#### `booking_events`

Immutable append-only lifecycle trail for every booking (status transitions, waves, reassignments, cancellations).

| Column        | Type & Constraints                                                         | Notes                                                                                                 |
| :------------ | :------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| `id`          | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                               |                                                                                                       |
| `booking_id`  | `uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE`                  |                                                                                                       |
| `event_type`  | `text NOT NULL`                                                            | e.g., `status_changed`, `wave_dispatched`, `rider_reassigned`, `fare_agreed`, `fare_mismatch_flagged` |
| `from_status` | `booking_status`                                                           |                                                                                                       |
| `to_status`   | `booking_status`                                                           |                                                                                                       |
| `actor_id`    | `uuid REFERENCES profiles(id)`                                             | Null for system/cron                                                                                  |
| `actor_role`  | `text NOT NULL CHECK (actor_role IN ('user', 'rider', 'admin', 'system'))` |                                                                                                       |
| `metadata`    | `jsonb NOT NULL DEFAULT '{}'`                                              | Previous/new rider IDs, wave number, reason, etc.                                                     |
| `created_at`  | `timestamptz NOT NULL DEFAULT now()`                                       |                                                                                                       |

#### `fare_change_requests`

| Column                      | Type & Constraints                                                        | Notes                 |
| :-------------------------- | :------------------------------------------------------------------------ | :-------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                              |                       |
| `booking_id`                | `uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE`                 |                       |
| `requested_by_rider_id`     | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT`                  |                       |
| `previous_fare_paise`       | `integer CHECK (previous_fare_paise IS NULL OR previous_fare_paise >= 0)` |                       |
| `proposed_fare_paise`       | `integer NOT NULL CHECK (proposed_fare_paise >= 0)`                       |                       |
| `reason`                    | `text NOT NULL`                                                           | Mandatory explanation |
| `status`                    | `fare_change_status NOT NULL DEFAULT 'pending'`                           |                       |
| `responded_by_user_id`      | `uuid REFERENCES profiles(id)`                                            |                       |
| `responded_at`              | `timestamptz`                                                             |                       |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                      |                       |

- **Partial Unique Index:**
  `CREATE UNIQUE INDEX idx_fare_change_one_pending_per_booking ON fare_change_requests (booking_id) WHERE status = 'pending';`

---

### 3.6 Feedback & Complaints

#### `ride_feedback`

| Column       | Type & Constraints                                               | Notes                                   |
| :----------- | :--------------------------------------------------------------- | :-------------------------------------- |
| `id`         | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                     |                                         |
| `booking_id` | `uuid NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE` | Max 1 user rating per completed booking |
| `user_id`    | `uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`       |                                         |
| `rider_id`   | `uuid NOT NULL REFERENCES riders(id) ON DELETE RESTRICT`         |                                         |
| `rating`     | `smallint NOT NULL CHECK (rating BETWEEN 1 AND 5)`               |                                         |
| `comment`    | `text`                                                           |                                         |
| `created_at` | `timestamptz NOT NULL DEFAULT now()`                             |                                         |

#### `complaints`

| Column                      | Type & Constraints                                                                                                      | Notes                                        |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------- | :------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                                                            |                                              |
| `booking_id`                | `uuid REFERENCES bookings(id) ON DELETE SET NULL`                                                                       | Optional (allows general service complaints) |
| `reporter_user_id`          | `uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT`                                                              |                                              |
| `against_rider_id`          | `uuid REFERENCES riders(id) ON DELETE SET NULL`                                                                         |                                              |
| `category`                  | `text NOT NULL CHECK (category IN ('overcharging', 'rider_behavior', 'delay', 'safety', 'vehicle_condition', 'other'))` |                                              |
| `description`               | `text NOT NULL`                                                                                                         |                                              |
| `status`                    | `complaint_status NOT NULL DEFAULT 'open'`                                                                              |                                              |
| `resolution_notes`          | `text`                                                                                                                  | Admin resolution                             |
| `resolved_by`               | `uuid REFERENCES profiles(id)`                                                                                          |                                              |
| `resolved_at`               | `timestamptz`                                                                                                           |                                              |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                                                                    |                                              |

---

### 3.7 Blood Donation & Public Enquiries

#### `blood_donors`

| Column                      | Type & Constraints                                        | Notes                                     |
| :-------------------------- | :-------------------------------------------------------- | :---------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`              |                                           |
| `user_id`                   | `uuid REFERENCES profiles(id) ON DELETE SET NULL`         | Optional; null for public web submissions |
| `full_name`                 | `text NOT NULL`                                           |                                           |
| `phone`                     | `text NOT NULL`                                           | E.164 normalized                          |
| `email`                     | `text`                                                    |                                           |
| `blood_group`               | `blood_group NOT NULL`                                    | Indexed for rapid filtering               |
| `age`                       | `smallint CHECK (age IS NULL OR (age BETWEEN 18 AND 65))` | Eligible blood donor range                |
| `city_area`                 | `text NOT NULL`                                           | Locality/ward in city                     |
| `last_donated_on`           | `date`                                                    | Used to check donation cooldown           |
| `is_available`              | `boolean NOT NULL DEFAULT true`                           |                                           |
| `is_verified`               | `boolean NOT NULL DEFAULT false`                          | Admin verification flag                   |
| `notes`                     | `text`                                                    |                                           |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                      |                                           |

- **Indexes:** `(blood_group, is_available, city_area)`, `(phone)`.

#### `blood_requests`

| Column                      | Type & Constraints                                                    | Notes                                     |
| :-------------------------- | :-------------------------------------------------------------------- | :---------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                          |                                           |
| `user_id`                   | `uuid REFERENCES profiles(id) ON DELETE SET NULL`                     | Optional; null for public web submissions |
| `requester_name`            | `text NOT NULL`                                                       |                                           |
| `requester_phone`           | `text NOT NULL`                                                       | E.164 normalized                          |
| `patient_name`              | `text NOT NULL`                                                       |                                           |
| `blood_group`               | `blood_group NOT NULL`                                                |                                           |
| `units_required`            | `smallint NOT NULL DEFAULT 1 CHECK (units_required BETWEEN 1 AND 20)` |                                           |
| `urgency`                   | `blood_request_urgency NOT NULL DEFAULT 'normal'`                     |                                           |
| `hospital_name`             | `text NOT NULL`                                                       |                                           |
| `hospital_address`          | `text NOT NULL`                                                       |                                           |
| `needed_by`                 | `timestamptz`                                                         |                                           |
| `status`                    | `blood_request_status NOT NULL DEFAULT 'open'`                        |                                           |
| `admin_notes`               | `text`                                                                |                                           |
| `handled_by`                | `uuid REFERENCES profiles(id)`                                        | Admin coordinator                         |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                  |                                           |

#### `contact_enquiries`

Stores public website contact/general enquiry form submissions.

| Column                      | Type & Constraints                                                               | Notes                                                 |
| :-------------------------- | :------------------------------------------------------------------------------- | :---------------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                     |                                                       |
| `full_name`                 | `text NOT NULL`                                                                  |                                                       |
| `phone`                     | `text`                                                                           |                                                       |
| `email`                     | `text`                                                                           | At least one of `phone` or `email` required (`CHECK`) |
| `subject`                   | `text NOT NULL`                                                                  |                                                       |
| `message`                   | `text NOT NULL`                                                                  |                                                       |
| `status`                    | `text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'responded', 'closed'))` |                                                       |
| `handled_by`                | `uuid REFERENCES profiles(id)`                                                   |                                                       |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                             |                                                       |

---

### 3.8 Notifications, Platform Config & Reliability Tables

#### `device_tokens`

| Column                      | Type & Constraints                                        | Notes                                            |
| :-------------------------- | :-------------------------------------------------------- | :----------------------------------------------- |
| `id`                        | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`              |                                                  |
| `user_id`                   | `uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE` |                                                  |
| `fcm_token`                 | `text NOT NULL UNIQUE`                                    | Unique per device registration                   |
| `platform`                  | `device_platform NOT NULL`                                |                                                  |
| `device_id`                 | `text`                                                    | Client hardware/app install identifier           |
| `is_active`                 | `boolean NOT NULL DEFAULT true`                           | Marked false when FCM reports unregistered token |
| `last_seen_at`              | `timestamptz NOT NULL DEFAULT now()`                      |                                                  |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                      |                                                  |

#### `notifications`

| Column       | Type & Constraints                                        | Notes                                                                                                  |
| :----------- | :-------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| `id`         | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`              |                                                                                                        |
| `user_id`    | `uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE` |                                                                                                        |
| `type`       | `text NOT NULL`                                           | e.g., `booking_offer`, `rider_assigned`, `ride_status`, `subscription_expiring`, `blood_request_alert` |
| `title`      | `text NOT NULL`                                           |                                                                                                        |
| `body`       | `text NOT NULL`                                           |                                                                                                        |
| `data`       | `jsonb NOT NULL DEFAULT '{}'`                             | Deep-link payload (`booking_id`, `offer_id`, etc.)                                                     |
| `read_at`    | `timestamptz`                                             |                                                                                                        |
| `fcm_status` | `notification_delivery_status NOT NULL DEFAULT 'pending'` |                                                                                                        |
| `fcm_error`  | `text`                                                    | Diagnostic error if push failed                                                                        |
| `created_at` | `timestamptz NOT NULL DEFAULT now()`                      |                                                                                                        |

#### `service_settings` (Singleton Row `id = 1`)

| Column                                  | Type & Constraints                                                              | Notes                                 |
| :-------------------------------------- | :------------------------------------------------------------------------------ | :------------------------------------ |
| `id`                                    | `smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1)`                                 | Enforces single configuration row     |
| `city_name`                             | `text NOT NULL`                                                                 | Operating city name                   |
| `service_center`                        | `extensions.geography(Point, 4326) NOT NULL`                                    | City center fallback boundary         |
| `service_radius_meters`                 | `integer NOT NULL DEFAULT 25000 CHECK (service_radius_meters > 0)`              | Max operating radius from city center |
| `service_polygon`                       | `extensions.geography(Polygon, 4326)`                                           | Optional exact city boundary polygon  |
| `initial_matching_radius_meters`        | `integer NOT NULL DEFAULT 5000`                                                 | Wave 1 matching radius                |
| `max_matching_radius_meters`            | `integer NOT NULL DEFAULT 15000`                                                | Expanded wave radius                  |
| `offer_batch_size`                      | `smallint NOT NULL DEFAULT 3 CHECK (offer_batch_size BETWEEN 1 AND 20)`         | Riders notified per wave              |
| `max_offer_waves`                       | `smallint NOT NULL DEFAULT 3 CHECK (max_offer_waves BETWEEN 1 AND 10)`          | Escalation waves before fallback      |
| `offer_timeout_seconds`                 | `integer NOT NULL DEFAULT 45 CHECK (offer_timeout_seconds BETWEEN 15 AND 300)`  | Per-wave timeout                      |
| `location_stale_seconds`                | `integer NOT NULL DEFAULT 60 CHECK (location_stale_seconds BETWEEN 20 AND 300)` | Freshness cutoff                      |
| `idle_location_interval_seconds`        | `integer NOT NULL DEFAULT 20`                                                   | Advised mobile client ping interval   |
| `active_ride_location_interval_seconds` | `integer NOT NULL DEFAULT 10`                                                   | Advised active-ride ping interval     |
| `emergency_phone`                       | `text NOT NULL`                                                                 | NGO emergency fallback helpline       |
| `active_razorpay_plan_id`               | `text`                                                                          | Active monthly subscription plan ID   |
| `monthly_subscription_amount_paise`     | `integer NOT NULL DEFAULT 50000`                                                | Display amount in paise               |
| `updated_by`                            | `uuid REFERENCES profiles(id)`                                                  |                                       |
| `updated_at`                            | `timestamptz NOT NULL DEFAULT now()`                                            |                                       |

#### `audit_logs` (Immutable)

| Column         | Type & Constraints                                | Notes                                                                 |
| :------------- | :------------------------------------------------ | :-------------------------------------------------------------------- |
| `id`           | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`      |                                                                       |
| `actor_id`     | `uuid REFERENCES profiles(id) ON DELETE SET NULL` | Null for system jobs                                                  |
| `actor_role`   | `text NOT NULL`                                   | `admin`, `system`, `service_role`                                     |
| `action`       | `text NOT NULL`                                   | e.g., `rider.approved`, `booking.manual_assigned`, `settings.updated` |
| `entity_type`  | `text NOT NULL`                                   | Table/domain name                                                     |
| `entity_id`    | `uuid`                                            | Target record ID                                                      |
| `before_state` | `jsonb`                                           | Snapshot before mutation                                              |
| `after_state`  | `jsonb`                                           | Snapshot after mutation                                               |
| `reason`       | `text`                                            | Optional admin rationale                                              |
| `request_id`   | `text`                                            | Correlation ID                                                        |
| `created_at`   | `timestamptz NOT NULL DEFAULT now()`              |                                                                       |

- **Immutability Rule:** No `UPDATE` or `DELETE` policies exist on `audit_logs` (plus a trigger denying `UPDATE`/`DELETE` even for privileged roles except superuser migrations).

#### `webhook_events` (Razorpay Idempotency)

| Column          | Type & Constraints                                                                       | Notes                              |
| :-------------- | :--------------------------------------------------------------------------------------- | :--------------------------------- |
| `id`            | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                                             |                                    |
| `provider`      | `text NOT NULL`                                                                          | e.g., `razorpay`                   |
| `event_id`      | `text NOT NULL`                                                                          | Provider unique delivery/event key |
| `event_type`    | `text NOT NULL`                                                                          | e.g., `subscription.charged`       |
| `payload`       | `jsonb NOT NULL`                                                                         |                                    |
| `status`        | `text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'failed'))` |                                    |
| `error_message` | `text`                                                                                   |                                    |
| `processed_at`  | `timestamptz`                                                                            |                                    |
| `created_at`    | `timestamptz NOT NULL DEFAULT now()`                                                     |                                    |

- **Unique Constraint:** `UNIQUE (provider, event_id)`.

#### `idempotency_keys`

| Column            | Type & Constraints                                           | Notes                                                                  |
| :---------------- | :----------------------------------------------------------- | :--------------------------------------------------------------------- |
| `id`              | `uuid PRIMARY KEY DEFAULT gen_random_uuid()`                 |                                                                        |
| `actor_id`        | `uuid REFERENCES profiles(id) ON DELETE CASCADE`             |                                                                        |
| `scope`           | `text NOT NULL`                                              | Endpoint/RPC name                                                      |
| `idempotency_key` | `text NOT NULL`                                              | Client-supplied key                                                    |
| `request_hash`    | `text NOT NULL`                                              | SHA-256 of canonical payload to detect key reuse with different params |
| `response_status` | `smallint`                                                   | Cached HTTP status                                                     |
| `response_body`   | `jsonb`                                                      | Cached response                                                        |
| `expires_at`      | `timestamptz NOT NULL DEFAULT (now() + interval '24 hours')` |                                                                        |
| `created_at`      | `timestamptz NOT NULL DEFAULT now()`                         |                                                                        |

- **Unique Constraint:** `UNIQUE (actor_id, scope, idempotency_key)`.

#### `rate_limits`

PostgreSQL-backed sliding/fixed window limiter (avoids Redis).

| Column          | Type & Constraints           | Notes                                                          |
| :-------------- | :--------------------------- | :------------------------------------------------------------- |
| `bucket_key`    | `text NOT NULL`              | e.g., `public_donor:ip:<hash>` or `booking_create:user:<uuid>` |
| `window_start`  | `timestamptz NOT NULL`       | Truncated window boundary                                      |
| `request_count` | `integer NOT NULL DEFAULT 1` | Atomically incremented via `INSERT ... ON CONFLICT DO UPDATE`  |
| `PRIMARY KEY`   | `(bucket_key, window_start)` |                                                                |

---

## 4. Row Level Security (RLS) & Access Control Matrix

**Global Mandate:** `ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;` is mandatory on **100% of tables in `public`**. No table is left unprotected.

### 4.1 Non-Recursive RLS Helper Functions (`SECURITY DEFINER`)

All helper functions execute with `STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp;` so policies never trigger recursive `profiles` lookups:

- `auth_is_active_user() -> boolean`: Returns `true` iff `auth.uid()` exists in `profiles` with `account_status = 'active'`.
- `auth_is_admin() -> boolean`: Returns `true` iff `auth.uid()` has `role = 'admin'` AND `account_status = 'active'`.
- `auth_current_rider_id() -> uuid`: Returns `riders.id` for `auth.uid()`, or `NULL`.
- `auth_is_approved_rider() -> boolean`: Returns `true` iff `auth_is_active_user()` AND user has a `riders` row with `approval_status = 'approved'`.
- `auth_can_view_rider_location(target_rider_id uuid) -> boolean`: Returns `true` iff caller is `auth_is_admin()`, OR caller owns `target_rider_id`, OR caller is the `user_id` of a `bookings` row where `assigned_rider_id = target_rider_id` AND `status IN ('accepted', 'arrived_at_pickup', 'in_progress')`.

### 4.2 Table Ownership & Policy Matrix

| Table                                               | `anon` (Unauthenticated)                                         | Authenticated `user` (active)                                                                         | Approved `rider` (active)                                            | `admin` (active)                             | Notes                                       |
| :-------------------------------------------------- | :--------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------- | :------------------------------------------ |
| `profiles`                                          | Deny                                                             | `SELECT`/`UPDATE` own row (protected cols guarded)                                                    | Same as `user`                                                       | `SELECT` all; mutations via admin RPC        | `INSERT` via auth trigger only              |
| `rider_applications`                                | Deny (submit via Edge Function)                                  | `SELECT`/`INSERT` own (`user_id = auth.uid()`)                                                        | Same as `user`                                                       | `SELECT` all; review via admin RPC           | No anonymous direct PostgREST writes        |
| `riders`                                            | Deny                                                             | `SELECT` own row; limited `SELECT` of assigned rider's safe fields during active booking via view/RPC | `SELECT`/`UPDATE` own safe fields (`vehicle_*`, `is_online` via RPC) | `SELECT` all; status mutations via admin RPC | Protected cols guarded by trigger           |
| `rider_documents`                                   | Deny                                                             | `SELECT`/`INSERT` own docs (when applicant/rider)                                                     | `SELECT`/`INSERT` own docs                                           | `SELECT` all; verify via admin RPC           | Files live in private storage bucket        |
| `rider_locations`                                   | Deny                                                             | `SELECT` ONLY when `auth_can_view_rider_location(rider_id)` is true                                   | `SELECT` own; `UPSERT` via RPC                                       | `SELECT` all                                 | Zero visibility once ride ends              |
| `rider_subscriptions`                               | Deny                                                             | Deny                                                                                                  | `SELECT` own                                                         | `SELECT` all                                 | Writes strictly `service_role` / webhook    |
| `subscription_payments`                             | Deny                                                             | Deny                                                                                                  | `SELECT` own                                                         | `SELECT` all                                 | Writes strictly `service_role` / webhook    |
| `bookings`                                          | Deny                                                             | `SELECT` own; create/cancel via RPC                                                                   | `SELECT` assigned bookings; status updates via RPC                   | `SELECT` all; dispatch/cancel via RPC        | Never allow raw client `UPDATE` on `status` |
| `booking_offers`                                    | Deny                                                             | `SELECT` offers for own bookings (non-sensitive summary if needed)                                    | `SELECT` own offers; accept/reject via RPC                           | `SELECT` all                                 | Mutations via RPC only                      |
| `booking_events`                                    | Deny                                                             | `SELECT` for own bookings                                                                             | `SELECT` for assigned bookings                                       | `SELECT` all                                 | Append-only via RPC/triggers                |
| `fare_change_requests`                              | Deny                                                             | `SELECT` for own bookings; respond via RPC                                                            | `SELECT` for assigned bookings; create via RPC                       | `SELECT` all                                 | Mutations via RPC only                      |
| `ride_feedback`                                     | Deny                                                             | `SELECT`/`INSERT` own for completed bookings                                                          | `SELECT` feedback on own rides                                       | `SELECT` all                                 | Immutable once submitted                    |
| `complaints`                                        | Deny                                                             | `SELECT`/`INSERT` own                                                                                 | `SELECT` own submitted complaints                                    | `SELECT` all; resolve via admin RPC          |                                             |
| `blood_donors`                                      | Deny (submit via Edge Function)                                  | `SELECT`/`UPDATE` own linked record                                                                   | Same as `user`                                                       | Full `SELECT`/manage via RPC                 | Protects donor PII from public scraping     |
| `blood_requests`                                    | Deny (submit via Edge Function)                                  | `SELECT` own linked requests                                                                          | Same as `user`                                                       | Full `SELECT`/manage via RPC                 | Protects patient PII                        |
| `contact_enquiries`                                 | Deny (submit via Edge Function)                                  | Deny                                                                                                  | Deny                                                                 | `SELECT`/manage via admin RPC                |                                             |
| `device_tokens`                                     | Deny                                                             | `SELECT`/`INSERT`/`UPDATE`/`DELETE` own                                                               | Same as `user`                                                       | Deny (service role sends FCM)                |                                             |
| `notifications`                                     | Deny                                                             | `SELECT` own; `UPDATE` `read_at` on own                                                               | Same as `user`                                                       | `SELECT` own                                 | Created by backend only                     |
| `service_settings`                                  | Public safe subset via view/RPC (`emergency_phone`, `city_name`) | Read public settings                                                                                  | Read operational intervals & settings                                | Read all; update via admin RPC               |                                             |
| `audit_logs`                                        | Deny                                                             | Deny                                                                                                  | Deny                                                                 | `SELECT` only                                | Append-only via backend helper              |
| `webhook_events`, `idempotency_keys`, `rate_limits` | Deny                                                             | Deny                                                                                                  | Deny                                                                 | Deny (service role only)                     | Internal infrastructure tables              |

---

### Addendum A — New Enums & Schema Additions (ADR-005)

#### New PostgreSQL Enums

| Enum Name             | Allowed Values                                            | Used In                    |
| :-------------------- | :-------------------------------------------------------- | :------------------------- |
| `donation_status`     | `created`, `authorized`, `captured`, `failed`, `refunded` | `donations.status`         |
| `sms_delivery_status` | `not_applicable`, `pending`, `sent`, `failed`, `skipped`  | `notifications.sms_status` |

#### New Sequence & Table: `donations`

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
| `notes`                     | `text`                                                                       | Optional donor message                                                         |
| `raw_payload`               | `jsonb NOT NULL DEFAULT '{}'`                                                | Sanitized Razorpay webhook payload                                             |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()`                                         |                                                                                |

- **80G Table-Level Check Constraint:**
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
- **RLS Policy for `donations`:**
  - `anon`: Deny direct PostgREST access (checkout via `create-donation-order` Edge Function; public receipt lookup via signed/token-scoped RPC if needed).
  - `authenticated` (`user`): `SELECT` own donations (`user_id = auth.uid()`).
  - `admin`: `SELECT` all donations. Writes strictly via `service_role` / webhook / audited admin RPC.

#### Column Additions to Existing Tables

1. **`profiles`:**
   - `blood_alert_opt_in boolean NOT NULL DEFAULT true` — controls whether the registered mobile user receives emergency blood push + SMS alerts.
2. **`blood_requests`:**
   - `broadcast_sent_at timestamptz` — timestamp when emergency push + SMS alerts were dispatched (prevents duplicate broadcasts).
   - `notified_users_count integer NOT NULL DEFAULT 0 CHECK (notified_users_count >= 0)` — audit count of alerted users.
3. **`notifications`:**
   - `sms_status sms_delivery_status NOT NULL DEFAULT 'not_applicable'`
   - `sms_error text`
   - `sms_provider_message_id text`
4. **`service_settings`:**
   - `donation_preset_amounts_paise integer[] NOT NULL DEFAULT ARRAY[50000, 100000, 250000, 500000]` (₹500, ₹1,000, ₹2,500, ₹5,000)
   - `ngo_80g_registration_number text` — printed on 80G receipts
   - `ngo_pan text` — NGO's own PAN printed on 80G receipts
   - `auto_broadcast_blood_requests boolean NOT NULL DEFAULT true` — toggles instant vs admin-approved emergency SMS+push broadcast

## 5. Supabase Storage Security Design

| Bucket Name       | Visibility                     | Size Limit | Allowed MIME Types                                         | Path Convention                             | Access Policy                                                                                                                                       |
| :---------------- | :----------------------------- | :--------- | :--------------------------------------------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rider-documents` | **Private** (`public = false`) | 5 MB       | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` | `{auth.uid()}/{document_type}/{uuid}.{ext}` | Owner can `INSERT`/`SELECT` paths matching `foldername(name)[1] = auth.uid()::text`. Admins (`auth_is_admin()`) can `SELECT` all. No `anon` access. |
| `avatars`         | Private or Authenticated Read  | 2 MB       | `image/jpeg`, `image/png`, `image/webp`                    | `{auth.uid()}/{uuid}.{ext}`                 | Owner can `INSERT`/`UPDATE`/`DELETE` own folder; authenticated users can `SELECT` via signed/scoped access.                                         |

---

## 6. Realtime Publication & Location Privacy

- **Enabled Realtime Streams (Minimal Surface):**
  - `bookings` (filtered by RLS: user sees own booking status updates; assigned rider sees assigned booking updates; admins see active operations).
  - `booking_offers` (filtered by RLS: rider receives new pending offers in real time).
  - `fare_change_requests` (filtered by RLS: user receives live fare revision prompts; rider receives approval/rejection).
  - `rider_locations` (filtered by `auth_can_view_rider_location(rider_id)` RLS—or Realtime Private Broadcast channel `booking:{booking_id}` authorized against active booking membership).
- **Mandatory Verification:** Automated RLS tests in Phase 2 and Phase 7 must prove that a user CANNOT read a rider's `rider_locations` row before acceptance or after ride completion/cancellation.
