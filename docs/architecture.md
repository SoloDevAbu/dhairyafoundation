# Dhairya Foundation — System Architecture

> **Document Status:** Approved Baseline (Source of Truth — Revised per ADR-005 & ADR-006)  
> **Scope:** Complete platform architecture with strict execution boundaries for backend-first, spec-driven development.

---

## 1. System Overview

**dhairyafoundation** is a single-city NGO operations platform supporting **ambulance booking/dispatch**, **blood donation management**, and **public monetary donations (with optional Section 80G receipts)**.

- **Target Geography:** Single city (configurable service boundary and matching radius).
- **Expected Initial Scale:** 100–1,000 daily active users.
- **Core Operational Philosophy:** High reliability, strict server-side security, low operational overhead, and zero premature infrastructure. Automated dispatch is always backed by manual administrator dispatch and an NGO emergency phone fallback.

### Platform Interfaces

All three client surfaces share **one unified Supabase backend**:

| Interface              | Location                        | Tech Stack                                     | Hosting                    | Audience                                                                            |
| :--------------------- | :------------------------------ | :--------------------------------------------- | :------------------------- | :---------------------------------------------------------------------------------- |
| **Public Website**     | `apps/web` (public route group) | Next.js + TypeScript                           | Cloudflare Pages / Workers | General public, monetary donors, prospective riders, blood donors, blood requesters |
| **Admin Dashboard**    | `apps/web` (admin route group)  | Next.js + TypeScript                           | Cloudflare Pages / Workers | Authorized NGO administrators                                                       |
| **Mobile Application** | `apps/mobile`                   | Expo + React Native + TypeScript (Expo Router) | Android / iOS              | Citizens (User Mode) and Approved Drivers (Rider Mode)                              |

---

## 2. Strict Agent Execution Boundaries (Backend-First Policy)

During all backend development phases (Phases 1–10), the coding agent operates under a **strict backend-only mandate**:

### Allowed Write Scope

- `supabase/` — Configuration (`config.toml`), SQL migrations (`migrations/`), Edge Functions (`functions/`), database tests (`tests/`), and seed scripts (`seed.sql`).
- `packages/shared/` (package name: `@workspace/shared`) — Framework-independent TypeScript types, generated Supabase database types, Zod validation schemas, enums, and domain constants.
- `docs/`, `specs/`, `tasks/` — Updating task completion status, recording ADRs when design conflicts arise, and maintaining documentation accuracy.
- Root-level backend scripts/config (e.g., adding backend test/typegen scripts to root `package.json` or `turbo.json` **only** when required by a phase task, without breaking existing web/mobile tasks).

### Strictly Forbidden Write Scope (DO NOT TOUCH)

- `apps/web/**` — No pages, layouts, components, hooks, styles, or Next.js configuration changes.
- `apps/mobile/**` — No Expo screens, components, navigation, native permissions, or React Native changes.
- `packages/ui/**`, `packages/eslint-config/**`, `packages/typescript-config/**` — Frozen during backend phases.
- Existing bootstrapped setup — Inspect existing files before editing. **Preserve** the initialized Turborepo configuration, `packages/shared` package name (`@workspace/shared`), existing `index.ts` exports, and any existing agent skills or `AGENTS.md`.

### Explicit Non-Goals & Forbidden Infrastructure

Do **not** introduce any of the following without a formally approved ADR overriding this document:

- Redis, Valkey, Memcached, or external caching servers.
- Kafka, RabbitMQ, BullMQ, SQS, or external message brokers.
- Separate Node.js/Express/NestJS/Fastify backend servers or microservices.
- Kubernetes, Docker Compose production stacks, or extra cloud compute tiers.
- Shared UI component packages between Next.js and React Native.

All backend persistence, spatial queries, authorization, realtime delivery, file storage, scheduled jobs, and serverless business logic MUST use **Supabase (PostgreSQL + PostGIS + Auth + Realtime + Storage + Edge Functions + pg_cron)**, plus **Razorpay Orders/Payments**, **Firebase Cloud Messaging (FCM)**, and an SMS provider for OTP & emergency blood alerts.

---

## 3. Repository & Monorepo Architecture

```text
project/
├── AGENTS.md                         # Project-wide agent rules
├── apps/
│   ├── web/                          # [FROZEN IN BACKEND PHASES] Next.js (Public + Admin)
│   └── mobile/                       # [FROZEN IN BACKEND PHASES] Expo React Native (User + Rider)
├── packages/
│   ├── shared/                       # Package name: @workspace/shared (framework-independent only)
│   │   ├── package.json              # Must retain "@workspace/shared"
│   │   └── src/
│   │       ├── types/
│   │       ├── schemas/
│   │       ├── constants/
│   │       └── index.ts
│   └── ui/                           # [FROZEN IN BACKEND PHASES] @workspace/ui
├── supabase/                         # Primary backend workspace
│   ├── config.toml                   # Local Supabase CLI configuration
│   ├── seed.sql                      # Idempotent development seed data
│   ├── migrations/                   # Timestamped, forward-only SQL migrations
│   ├── functions/                    # Deno TypeScript Supabase Edge Functions
│   │   ├── _shared/                  # Reusable Edge Function utilities (auth, validation, responses, logging, turnstile, rate-limit, razorpay, sms)
│   │   └── <function-name>/          # Domain Edge Functions
│   └── tests/                        # Automated SQL/RLS/RPC & Edge Function tests
├── docs/
│   ├── architecture.md               # This document
│   ├── database-design.md            # Schema, constraints, indexes, RLS, ownership
│   ├── api-contracts.md              # Standard envelopes, error codes, endpoints & RPC contracts
│   ├── environments.md               # Local/staging/production secrets & migration guide
│   └── decisions/                    # Architecture Decision Records (ADRs 001–006+)
├── specs/                            # Phase-wise detailed specifications (phase-01 through phase-10)
├── tasks/                            # Phase-wise granular task checklists (phase-01 through phase-10)
└── .agents/skills/                   # Project & supervisor skills
```

### `@workspace/shared` Rules

1. **Inspect before editing:** Respect `packages/shared/src/{types,constants,schemas}/index.ts` and keep `packages/shared/package.json` `"exports"` in sync.
2. **Zero runtime framework coupling:** Never import React, React Native, Next.js, or Deno-only globals inside `@workspace/shared`.
3. **Pure TypeScript + Zod:** Only export database generated types, DTO interfaces, Zod validation schemas, error codes, and domain constants.
4. **Edge Function compatibility:** Supabase Edge Functions run on Deno with pinned imports in `supabase/functions/deno.json`; keep error codes synchronized via automated parity tests.

---

## 4. Backend Execution Model (Where Logic Lives)

Every backend capability MUST be placed in exactly one of three Supabase layers according to this decision matrix. Never duplicate business logic across clients or across multiple layers.

| Layer                                             | Purpose                                                                                        | Mandatory Use Cases                                                                                                                                                                                                                                                                                                | Never Use For                                                                                                                                                            |
| :------------------------------------------------ | :--------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. PostgREST + RLS** (Direct table/view access) | Simple authenticated reads and strictly scoped self-service profile updates                    | Reading own profile, reading own booking/commission/donation history, reading admin lists, reading `public_service_settings`                                                                                                                                                                                       | Multi-table atomic state transitions, payment verification, dispatch matching, commission ledger mutations, privileged admin actions, unauthenticated public submissions |
| **2. PostgreSQL Functions (`RPC`)**               | Atomic, transactional, data-intensive, and concurrency-critical operations                     | Atomic booking creation + PostGIS distance/fare estimation + Wave 1 offers, atomic rider acceptance (`FOR UPDATE`), ride status transitions + cash-ride commission posting & dues blocking, fare change approval & mismatch detection, rider location upsert, manual admin dispatch/reassignment, audit log writes | Calling third-party HTTP APIs (Razorpay, FCM, SMS, Turnstile), webhook signature verification                                                                            |
| **3. Supabase Edge Functions** (Deno TypeScript)  | External integrations, webhook processing, public unauthenticated ingestion, and orchestration | Razorpay Order creation (online ride payments, rider commission settlements, public donations) & unified HMAC webhook processing, FCM + SMS dispatch, public website form ingestion (Turnstile + PostgreSQL rate limiting), multi-step orchestration combining RPCs + notifications                                | Raw SQL transactions that belong inside a single PostgreSQL RPC (Edge Functions should invoke RPCs for atomic DB mutations)                                              |

### Core Rule on Transactions

Whenever an operation mutates more than one table or enforces a concurrency/accounting invariant (e.g., accepting a ride offer, completing a cash ride and updating commission dues, or processing a Razorpay payment capture), the entire database mutation MUST execute inside a **single PostgreSQL RPC transaction**. Edge Functions orchestrate external side effects (FCM/SMS) _after_ the RPC commits.

---

## 5. Core Domain Architectures

### 5.1 Authentication, Identity & Role-Based Access Control (RBAC)

- **Auth Provider:** Supabase Auth.
- **Supported Login/Signup Methods:**
  1. Email + Password
  2. Phone + OTP (SMS provider configured via Supabase Auth settings)
- **Single Identity Principle:** Every authenticated user maps 1:1 to `auth.users(id)` via `public.profiles`. Phone and email identifiers are normalized (E.164 for phone, lowercased/trimmed for email, empty strings converted to `NULL`) and synchronized on both insert and update triggers.
- **Role & Capability Model:**
  - Every account starts as a standard `user`.
  - **Rider Capability** is governed by a dedicated `riders` record (`approval_status`: `pending` / `approved` / `rejected` / `suspended`) controlled exclusively by backend admin RPCs.
  - **Commission Dues Lock** (`is_dues_blocked`, `unpaid_cash_rides_count`, `commission_due_paise`) is maintained exclusively by backend RPCs and verified payment webhooks—never writable by riders.
  - **Admin Role** is stored in `profiles.role` protected by column-guard triggers and RLS (never `user_metadata`).
- **Enforcement:**
  - All authorization is enforced via PostgreSQL RLS policies and explicit checks inside `SECURITY DEFINER` RPCs / Edge Functions.
  - Account suspension or deactivation immediately blocks new bookings, forces any linked rider offline, and denies privileged API actions.

### 5.2 Ambulance Booking, Per-KM Pricing & Atomic Dispatch Engine

Designed for single-city reliability (100–1,000 DAU) without distributed queues:

1. **Rider Eligibility Gate (Evaluated Server-Side in SQL):**
   A rider is eligible for automated dispatch if and only if ALL six conditions hold:
   - `profiles.account_status = 'active'` and `riders.approval_status = 'approved'`.
   - `riders.is_online = true`.
   - **Within Cash-Ride Commission Cap:** `riders.is_dues_blocked = false` AND `riders.unpaid_cash_rides_count < service_settings.max_unpaid_cash_rides`.
   - No active booking currently assigned to the rider.
   - Fresh location record (`rider_locations.updated_at >= now() - interval '<configured_staleness_seconds>'`, default 60s).
   - Location falls within the configured city service area and matching radius (PostGIS `ST_DWithin` / `ST_Covers` on `geography(Point, 4326)`).

2. **Server-Side Distance & Per-KM Fare Estimation:**
   - Admins configure `per_km_rate_paise` (e.g., `1000` paise = ₹10/km), `base_fare_paise` (default `0`), `minimum_fare_paise` (default `0`), and `road_distance_multiplier` (default `1.0`) in `service_settings`.
   - When a user requests an ambulance with pickup & destination coordinates, the backend validates both coordinates against the city service area, computes `estimated_distance_meters` using PostGIS `ST_Distance(pickup_location, destination_location) * road_distance_multiplier`, and calculates:
     `estimated_fare_paise = GREATEST(minimum_fare_paise, base_fare_paise + ROUND((estimated_distance_meters / 1000.0) * per_km_rate_paise))`.
   - The booking snapshots `per_km_rate_paise_snapshot`, `base_fare_paise_snapshot`, `estimated_distance_meters`, `estimated_fare_paise`, `agreed_fare_paise = estimated_fare_paise`, and `commission_rate_bps_snapshot = service_settings.commission_rate_bps`.
   - Updating `per_km_rate_paise` or `commission_rate_bps` in `service_settings` immediately applies to all newly created bookings without mutating existing active or completed bookings.

3. **Matching & Offer Waves:**
   - PostGIS selects the nearest eligible riders ordered by `ST_Distance` from pickup.
   - The system creates time-bounded `booking_offers` rows (`expires_at`) and triggers FCM push notifications to offered riders showing pickup, destination, estimated distance, and estimated fare.

4. **Atomic First-Accept-Wins:**
   - Rider calls `accept_booking_offer(offer_id)`.
   - PostgreSQL RPC acquires deterministic row-level locks (`SELECT ... FOR UPDATE`) on booking, offer, and rider rows.
   - Re-verifies inside the transaction: booking is still unassigned/open, offer is `pending` and `expires_at > now()`, rider is still eligible (including **not dues-blocked**) and has no active ride.
   - Atomically sets booking status to `accepted`, marks winning offer `accepted`, marks sibling pending offers `superseded`, and logs `booking_events`.
   - Concurrent second acceptances deterministically fail with `BOOKING_ALREADY_ASSIGNED`.

5. **Offer Expiration, Escalation & Fallback (No Redis/Kafka):**
   - Scheduled PostgreSQL job (`pg_cron`, every 15–30 seconds) invokes `process_expired_booking_offers()` to expire overdue pending offers and escalate to the next wave of unoffered eligible riders.
   - If no eligible riders remain, the booking transitions to `no_rider_available`, alerts administrators, and returns the NGO emergency contact phone number.
   - **Manual Override:** Administrators can manually assign or reassign an approved, active rider via an audited admin RPC.

### 5.3 Ride Lifecycle & Fare Accountability

All booking state transitions are enforced by a backend state machine (`enforce_booking_state_machine()`). Clients cannot arbitrarily patch booking statuses.

- **Primary Lifecycle States:**
  `requested` -> `offering` -> `accepted` -> `arrived_at_pickup` -> `in_progress` -> `completed`
- **Exceptional States:**
  `no_rider_available`, `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin`, `expired`
- **Reassignment:** An admin reassignment moves an `accepted` or `arrived_at_pickup` ride to a new rider (or back to `offering`), logging previous/new rider, admin actor, and reason in `booking_events` and `audit_logs`.
- **Fare Accountability (Cash & Online Rides):**
  1. Initial `agreed_fare_paise` starts at the server-calculated `estimated_fare_paise` (derived from `per_km_rate_paise`).
  2. If route changes or waiting charges require an adjustment before completion, the rider submits a `fare_change_request` requiring explicit user approval before updating `agreed_fare_paise` (and recalculating `commission_amount_paise`).
  3. **For Online Rides (`payment_method = 'online'`):** The user pays `agreed_fare_paise` via Razorpay Order (`ride_payments`), verified exclusively by webhook.
  4. **For Cash Rides (`payment_method = 'cash'`):** The user pays the rider directly in cash/UPI. On completion, the rider reports `rider_reported_fare_paise` and the user confirms `user_confirmed_fare_paise`. Any mismatch between reported, confirmed, and agreed fare automatically sets `fare_mismatch = true` and opens an admin dispute review item (`fare_dispute_status = 'flagged'`).

### 5.4 Live Location Tracking

- **Storage Pattern:** One row per rider in `rider_locations` (`rider_id` PRIMARY KEY, `location geography(Point, 4326)`, `latitude`, `longitude`, `heading`, `speed_mps`, `accuracy_meters`, `updated_at`), updated via `UPSERT`. Never insert an append-only GPS trail row per ping.
- **Update Cadence (Configurable Defaults):**
  - Online & idle: every 15–30 seconds (default 20s).
  - Active ride: every 5–15 seconds (default 10s).
  - Stale threshold: 45–60 seconds (default 60s, configurable via `service_settings`).
- **Spatial Indexing:** `GIST` index on `rider_locations(location)` plus `updated_at DESC`.
- **Realtime Delivery & Access Control:**
  - A rider can only write their own location.
  - A regular user can ONLY read/subscribe to the assigned rider's location during an **active** booking (`accepted`, `arrived_at_pickup`, `in_progress`). Access terminates immediately upon completion or cancellation.
  - Administrators can read active rider locations for operational monitoring.

### 5.5 Per-Ride Commission, Cash Dues Cap & Online Ride Payments (Razorpay)

- **Admin-Configurable Commission Rate:** Configured in `service_settings.commission_rate_bps` (integer basis points, e.g. `200` = 2%, `300` = 3%) and `service_settings.max_unpaid_cash_rides` (e.g. `5` unpaid cash rides before block).
- **Online Ride Payment Flow (`payment_method = 'online'`):**
  1. User (for an active/completed online booking) invokes `create-ride-payment-order` Edge Function.
  2. Backend creates a Razorpay Order for `bookings.agreed_fare_paise`, inserts `ride_payments` (`status = 'created'`), and returns `razorpay_order_id` + public key ID.
  3. On verified `razorpay-webhook` (`payment.captured` / `order.paid`), an atomic PostgreSQL RPC marks `ride_payments.status = 'captured'`, computes `commission_amount_paise` and `rider_net_amount_paise`, marks `bookings.commission_settled = true`, increments `riders.online_earnings_payable_paise`, and appends an `online_ride_commission` entry to `rider_commission_ledger`.
- **Cash Ride Commission & Dues-Cap Blocking (`payment_method = 'cash'`):**
  1. When a cash ride transitions to `completed`, the RPC calculates `commission_amount_paise = ROUND((final_fare_paise * commission_rate_bps_snapshot) / 10000.0)` (using `COALESCE(agreed_fare_paise, rider_reported_fare_paise, estimated_fare_paise)`).
  2. Atomically increments `riders.unpaid_cash_rides_count += 1` and `riders.commission_due_paise += commission_amount_paise`, and logs a `cash_ride_commission` entry in `rider_commission_ledger`.
  3. If `riders.unpaid_cash_rides_count >= service_settings.max_unpaid_cash_rides` AND `riders.commission_due_paise > 0`, sets `riders.is_dues_blocked = true` and forces `riders.is_online = false`.
  4. Blocked riders receive `COMMISSION_DUES_LIMIT_REACHED` (`403`) if they attempt to go online or accept any booking offer.
- **Rider Commission Settlement Flow (Unblocking):**
  1. Rider invokes `create-commission-settlement-order` Edge Function to pay their full `commission_due_paise` via Razorpay Order (`rider_commission_settlements`).
  2. On verified `razorpay-webhook` capture (or via audited `admin_record_rider_commission_settlement` for offline cash handover to the NGO office), an atomic RPC credits the rider's ledger (`settlement_payment`), subtracts `commission_due_paise`, resets `unpaid_cash_rides_count = 0` and `is_dues_blocked = false` once dues are cleared, and sets `last_commission_settled_at = now()`.
- **Trust Boundary:** Frontend payment callbacks are **never trusted**. All online ride payments, commission settlements, and donations transition to `captured` exclusively via HMAC-verified `razorpay-webhook` processing (deduplicated via `webhook_events`) or server-side Razorpay API reconciliation.

### 5.6 Blood Donation & Public Enquiry Pipelines

- Public website forms (**Rider Application**, **Blood Donor Registration/Enquiry**, **Blood Requirement Request**, **Contact Enquiry**, **Public Donation**) work without requiring user login.
- **Abuse & Spam Protection:** Never expose anonymous `INSERT` RLS policies directly on core tables. All public submissions route through dedicated Edge Functions that:
  1. Validate payload strictly with Zod schemas from `@workspace/shared`.
  2. Verify Cloudflare Turnstile (`X-Turnstile-Token`, bypassable ONLY when `APP_ENV=local` and `TURNSTILE_BYPASS=true`).
  3. Enforce IP/phone rate limits via PostgreSQL `rate_limits`.
  4. Insert sanitized records via service role and dispatch relevant notifications.

### 5.7 Push Notifications (FCM)

- Device FCM tokens are registered per authenticated user/device in `device_tokens` (supporting multi-device login and automatic invalidation of unregistered tokens).
- Outbound push notifications dispatch from Edge Functions via Firebase Cloud Messaging HTTP v1 API.
- **Failure Tolerance:** FCM/SMS failures MUST NEVER roll back a committed booking, acceptance, ride completion, or payment transaction. Delivery status and diagnostic errors are persisted on `notifications`.

### 5.8 Public Monetary Donations & 80G Receipts (Razorpay Orders)

- **Model:** One-time public donations (preset amounts or custom amount in paise) processed via **Razorpay Orders**—sharing the same verified webhook pipeline as online ride payments and commission settlements.
- **80G Tax Certificate Support:**
  - Donors choose between donating **with an 80G certificate** (`requires_80g = true`) or **without an 80G certificate** (`requires_80g = false`).
  - If `requires_80g = true`, the backend enforces donor legal name, valid 10-character Indian PAN, postal address, and email/phone before order creation.
  - If `requires_80g = false`, donors may contribute with minimal or anonymous details without PAN or address.
- **Receipt Issuance:** On verified webhook capture, the backend atomically assigns a monotonic receipt number (`DF-80G-YYYY-NNNNNN` or `DF-DON-YYYY-NNNNNN`) from `donation_receipt_seq`.

### 5.9 Emergency Blood Request Alerts (FCM Push + SMS)

- When an urgent/emergency blood request (urgency `urgent`/`critical` or `needed_by` within 24 hours) is submitted, the backend queries eligible registered accounts/donors matching the requested `blood_group` (respecting `profiles.blood_alert_opt_in`, availability, and the 90-day post-donation cooldown).
- Matched recipients receive **both**:
  1. **FCM push notification** on registered mobile devices, and
  2. **Emergency SMS text message** via `supabase/functions/_shared/sms.ts` (safely stubbed when `APP_ENV=local`).
- Delivery outcomes (`fcm_status` and `sms_status`) are logged per notification, and `blood_requests.broadcast_sent_at` prevents duplicate blasts.

---

## 6. Cross-Cutting Architecture & Non-Functional Standards

### 6.1 Security Invariants

1. **RLS Everywhere:** Row Level Security MUST be enabled on 100% of tables in `public` (enforced by end-of-migration SQL assertions).
2. **Zero Client Secret Exposure:** `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secret/webhook keys, FCM private keys, and SMS provider credentials MUST NEVER appear in client bundles, migrations, seed files, logs, or committed `.env` files.
3. **Private Document Storage:** Rider KYC documents live in a private Supabase Storage bucket (`rider-documents`) scoped to `{auth.uid()}/...` for owners and full read access for active admins.
4. **Input Validation:** Every Edge Function validates inputs with Zod and every RPC re-validates critical bounds and authorization server-side.
5. **Audit Logging:** Every administrative mutation (rider approval/rejection/suspension, manual dispatch/reassignment, commission settlement recording, fare dispute resolution, pricing/commission settings updates, blood request management) writes an immutable record to `audit_logs`.

### 6.2 Reliability, Concurrency & Idempotency

- **Idempotency Keys:** Side-effecting mutations (`create-booking`, `create-ride-payment-order`, `create-commission-settlement-order`, `create-donation-order`, `request-fare-change`) accept `Idempotency-Key` stored in `idempotency_keys` (24h TTL).
- **Webhook Idempotency:** `razorpay-webhook` deduplicates strictly by unique provider `event_id` in `webhook_events` inside an atomic database transaction.
- **Deterministic Locking:** Multi-row RPC transactions acquire `FOR UPDATE` locks in consistent order to eliminate deadlocks.
- **Database Constraints:** Business invariants (non-negative paise, basis points `0..5000`, valid coordinates, 80G required fields, one active booking per rider/user, valid state transitions) are enforced directly in PostgreSQL.

### 6.3 Environments & Configuration

Environments (`Hosted Dev/Staging` active default, `Production`, and optional `local` Docker fallback) follow `docs/environments.md`. All schema changes flow strictly via forward-only timestamped SQL migrations in `supabase/migrations/` pushed via `supabase db push --remote` (never via manual dashboard edits or `db reset` on hosted projects).

---

## 7. Spec-Driven Workflow & Conflict Resolution

Every backend phase follows this mandatory execution loop:

1. Read `AGENTS.md`, `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/001–006`, the active `specs/phase-XX-*.md`, and `tasks/phase-XX.md`.
2. Implement one task at a time in dependency order.
3. Run automated verification (`pnpm backend:verify`) after implementation.
4. Update `tasks/phase-XX.md` status upon verified completion.
5. **Conflict Rule:** If implementation exposes a contradiction or technical flaw in a specification or architecture doc, record the resolution in `docs/decisions/` and update the affected spec—never silently deviate from the agreed architecture.
