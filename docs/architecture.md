# Dhairya Foundation — System Architecture

> **Document Status:** Approved Baseline (Source of Truth)  
> **Scope:** Complete platform architecture with strict execution boundaries for backend-first, spec-driven development.

---

## 1. System Overview

**dhairyafoundation** is a single-city NGO operations platform supporting **ambulance booking/dispatch** and **blood donation management**.

- **Target Geography:** Single city (configurable service boundary and matching radius).
- **Expected Initial Scale:** 100–1,000 daily active users.
- **Core Operational Philosophy:** High reliability, strict server-side security, low operational overhead, and zero premature infrastructure. Automated dispatch is always backed by manual administrator dispatch and an NGO emergency phone fallback.

### Platform Interfaces

All three client surfaces share **one unified Supabase backend**:

| Interface              | Location                        | Tech Stack                                     | Hosting                    | Audience                                                           |
| :--------------------- | :------------------------------ | :--------------------------------------------- | :------------------------- | :----------------------------------------------------------------- |
| **Public Website**     | `apps/web` (public route group) | Next.js + TypeScript                           | Cloudflare Pages / Workers | General public, prospective riders, blood donors, blood requesters |
| **Admin Dashboard**    | `apps/web` (admin route group)  | Next.js + TypeScript                           | Cloudflare Pages / Workers | Authorized NGO administrators                                      |
| **Mobile Application** | `apps/mobile`                   | Expo + React Native + TypeScript (Expo Router) | Android / iOS              | Citizens (User Mode) and Approved Drivers (Rider Mode)             |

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
- Existing bootstrapped setup — Inspect existing files before editing. **Preserve** the initialized Turborepo configuration, `packages/shared` package name (`@workspace/shared`), existing `index.ts` exports, and any existing agent skills or `AGENTS.md`.

### Explicit Non-Goals & Forbidden Infrastructure

Do **not** introduce any of the following without a formally approved ADR overriding this document:

- Redis, Valkey, Memcached, or external caching servers.
- Kafka, RabbitMQ, BullMQ, SQS, or external message brokers.
- Separate Node.js/Express/NestJS/Fastify backend servers or microservices.
- Kubernetes, Docker Compose production stacks, or extra cloud compute tiers.
- Shared UI component packages between Next.js and React Native.

All backend persistence, spatial queries, authorization, realtime delivery, file storage, scheduled jobs, and serverless business logic MUST use **Supabase (PostgreSQL + PostGIS + Auth + Realtime + Storage + Edge Functions + pg_cron)**, plus **Razorpay Subscriptions** and **Firebase Cloud Messaging (FCM)**.

---

## 3. Repository & Monorepo Architecture

```text
project/
├── AGENTS.md                         # Project-wide agent rules (already initialized)
├── apps/
│   ├── web/                          # [FROZEN IN BACKEND PHASES] Next.js (Public + Admin)
│   └── mobile/                       # [FROZEN IN BACKEND PHASES] Expo React Native (User + Rider)
├── packages/
│   └── shared/                       # Package name: @workspace/shared (framework-independent only)
│       ├── package.json              # Must retain "@workspace/shared"
│       └── src/ (or existing layout) # Inspect actual layout first; holds types, schemas, constants
├── supabase/                         # Primary backend workspace
│   ├── config.toml                   # Local Supabase CLI configuration
│   ├── seed.sql                      # Idempotent development seed data
│   ├── migrations/                   # Timestamped, forward-only SQL migrations
│   ├── functions/                    # Deno TypeScript Supabase Edge Functions
│   │   ├── _shared/                  # Reusable Edge Function utilities (auth, validation, responses, logging)
│   │   └── <function-name>/          # Domain Edge Functions
│   └── tests/                        # Automated SQL/RLS/RPC & Edge Function tests
├── docs/
│   ├── architecture.md               # This document
│   ├── database-design.md            # Schema, constraints, indexes, RLS, ownership
│   ├── api-contracts.md              # Standard envelopes, error codes, endpoints & RPC contracts
│   └── decisions/                    # Architecture Decision Records (ADRs)
├── specs/                            # Phase-wise detailed specifications (phase-01 through phase-10)
├── tasks/                            # Phase-wise granular task checklists (phase-01 through phase-10)
└── .agents/skills/                   # Project & supervisor skills (already initialized)
```

### `@workspace/shared` Rules

1. **Inspect before editing:** Verify the exact existing folder layout inside `packages/shared/` (`types/`, `schemas/`, `constants/`, `index.ts`) before adding files. Preserve existing exports.
2. **Zero runtime framework coupling:** Never import React, React Native, Next.js, or Deno-only globals inside `@workspace/shared`.
3. **Pure TypeScript + Zod:** Only export database generated types, DTO interfaces, Zod validation schemas, error codes, and domain constants (e.g., ride state enums, blood group enums, location freshness defaults).
4. **Edge Function compatibility:** Supabase Edge Functions run on Deno. Either import shared pure-TS files via relative/import-map paths configured in `supabase/functions/deno.json` or keep Zod/types compatible with both Node/pnpm and Deno without Node-only built-ins (`fs`, `path`, `crypto`).

---

## 4. Backend Execution Model (Where Logic Lives)

Every backend capability MUST be placed in exactly one of three Supabase layers according to this decision matrix. Never duplicate business logic across clients or across multiple layers.

| Layer                                             | Purpose                                                                                        | Mandatory Use Cases                                                                                                                                                                                                                                                                     | Never Use For                                                                                                                                                             |
| :------------------------------------------------ | :--------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. PostgREST + RLS** (Direct table/view access) | Simple authenticated reads and strictly scoped self-service profile updates                    | Reading own profile, reading own booking history, reading blood donor/request lists (admin), reading public non-sensitive service settings                                                                                                                                              | Multi-table atomic state transitions, payment verification, dispatch matching, privileged admin actions requiring audit logs, unauthenticated public form submissions     |
| **2. PostgreSQL Functions (`RPC`)**               | Atomic, transactional, data-intensive, and concurrency-critical operations                     | Atomic booking creation + initial offer generation, atomic rider offer acceptance (`FOR UPDATE`), ride status transitions, fare change approval & mismatch detection, PostGIS nearest-rider lookup, rider location upsert, admin manual rider assignment/reassignment, audit log writes | Calling third-party HTTP APIs (Razorpay, FCM, Turnstile), webhook signature verification                                                                                  |
| **3. Supabase Edge Functions** (Deno TypeScript)  | External integrations, webhook processing, public unauthenticated ingestion, and orchestration | Razorpay subscription creation & HMAC webhook processing, FCM push notification dispatch, public website form ingestion (with anti-abuse/CAPTCHA + rate limiting), multi-step orchestration combining RPCs + FCM notifications, signed storage URL generation if custom rules apply     | Raw SQL transactions that belong inside a single PostgreSQL RPC (Edge Functions should call RPCs for atomic DB mutations instead of running multi-roundtrip REST updates) |

### Core Rule on Transactions

Whenever an operation mutates more than one table or enforces a concurrency invariant (e.g., accepting a ride offer while expiring sibling offers and locking the rider), the entire mutation MUST execute inside a **single PostgreSQL RPC transaction**. Edge Functions orchestrate external side effects (like sending FCM notifications) _after_ the RPC commits.

---

## 5. Core Domain Architectures

### 5.1 Authentication, Identity & Role-Based Access Control (RBAC)

- **Auth Provider:** Supabase Auth.
- **Supported Login/Signup Methods:**
  1. Email + Password
  2. Phone + OTP (SMS provider configured via Supabase Auth hooks/settings)
- **Single Identity Principle:** Every authenticated user maps 1:1 to `auth.users(id)` via a `profiles` table. Phone and email identifiers must be normalized (E.164 for phone, lowercased/trimmed for email) to prevent fragmented accounts.
- **Role & Capability Model:**
  - Every account starts as a standard `user`.
  - **Rider Capability** is NOT a self-editable flag. It is governed by a dedicated `riders` record (`approval_status`: `pending` / `approved` / `rejected` / `suspended`) controlled exclusively by backend admin RPCs.
  - **Admin Role** is stored in a restricted database table/column protected against user writes (and optionally mirrored into JWT `app_metadata` via a Custom Access Token Auth Hook—**never** `user_metadata`, which clients can modify).
- **Enforcement:**
  - All authorization is enforced via PostgreSQL RLS policies and explicit checks inside `SECURITY DEFINER` RPCs / Edge Functions.
  - Account suspension or deactivation immediately blocks new bookings, rider eligibility, and privileged API actions at the database/backend layer.

### 5.2 Ambulance Booking & Atomic Dispatch Engine

Designed for single-city reliability (100–1,000 DAU) without distributed queues:

1. **Rider Eligibility Gate (Evaluated Server-Side in SQL):**
   A rider is eligible for automated dispatch if and only if ALL six conditions hold:
   - `approval_status = 'approved'` and account is active (not suspended/deactivated).
   - `is_online = true`.
   - Active subscription (`subscription_status = 'active'` and `current_period_end > now()`).
   - No active booking currently assigned to the rider.
   - Fresh location record (`rider_locations.updated_at >= now() - interval '<configured_staleness_seconds>'`, default 45–60s).
   - Location falls within the configured city service area and matching radius (computed using PostGIS `ST_DWithin` on `geography(Point, 4326)`).

2. **Matching & Offer Waves:**
   - User submits booking (pickup & destination coordinates + addresses + optional idempotency key).
   - Backend validates coordinates against service bounds and prevents duplicate concurrent active bookings per user (unless explicitly permitted by config).
   - PostGIS selects the nearest eligible riders ordered by `ST_Distance`.
   - The system creates time-bounded `booking_offers` rows (with `expires_at`) and triggers FCM push notifications to offered riders.

3. **Atomic First-Accept-Wins:**
   - Rider calls `accept_booking_offer(offer_id)`.
   - PostgreSQL RPC acquires row-level locks (`SELECT ... FOR UPDATE`) on the booking, offer, and rider rows in deterministic lock order to prevent deadlocks.
   - Re-verifies inside the transaction: booking is still unassigned/open, offer is `pending` and `expires_at > now()`, rider is still eligible and has no active ride.
   - Atomically sets booking status to `rider_assigned` / `accepted`, marks winning offer `accepted`, marks all competing pending offers `superseded`/`expired`, and logs the state transition.
   - Any concurrent second acceptance deterministically fails with a typed conflict error (`BOOKING_ALREADY_ASSIGNED`).

4. **Offer Expiration, Escalation & Fallback (No Redis/Kafka):**
   - Scheduled PostgreSQL job (`pg_cron`, running every 15–30 seconds, or an equivalent scheduled Edge Function trigger) expires overdue `pending` offers where `expires_at <= now()`.
   - If a booking still has no assigned rider after wave expiration or all riders reject, the escalation function dispatches the next wave of previously unoffered eligible riders (up to configured max waves/radius).
   - If no eligible riders remain, the booking transitions to `no_rider_available` (or `awaiting_admin_dispatch`), alerts administrators, and surfaces the NGO emergency contact phone number to the user.
   - **Manual Override:** Administrators can manually assign or reassign any approved/active rider at any valid stage via an audited admin RPC.

### 5.3 Ride Lifecycle & Fare Accountability

All booking state transitions are enforced by a backend state machine (PostgreSQL trigger/RPC validation). Clients cannot arbitrarily patch booking statuses.

- **Primary Lifecycle States:**
  `requested` -> `offering` -> `accepted` -> `arrived_at_pickup` -> `in_progress` -> `completed`
- **Exceptional States:**
  `no_rider_available`, `cancelled_by_user`, `cancelled_by_rider`, `cancelled_by_admin`, `expired`
- **Reassignment:** An admin reassignment moves an `accepted` or `arrived_at_pickup` ride to a new rider (or back to `offering`), logging the previous rider, new rider, admin actor, and reason in both ride events and audit logs.
- **Fare Accountability (Direct Cash/UPI Payment Model):**
  The platform does not process per-ride fares. To prevent overcharging and disputes:
  1. Initial agreed fare is recorded on booking/acceptance.
  2. Any mid-ride or pre-ride fare revision creates a `fare_change_request` requiring explicit user approval before updating the agreed fare; full history is preserved.
  3. On completion, the rider submits `rider_reported_fare`.
  4. The user submits `user_confirmed_fare`.
  5. If `rider_reported_fare != user_confirmed_fare` (or differs from the approved agreed fare), the backend automatically flags `fare_mismatch = true` and opens a review item for the admin dashboard.

### 5.4 Live Location Tracking

- **Storage Pattern:** One row per rider in `rider_locations` (`rider_id` PRIMARY KEY, `location geography(Point, 4326)`, `heading`, `speed`, `accuracy`, `updated_at`), updated via `UPSERT`. Never insert an append-only history row on every GPS ping.
- **Update Cadence (Configurable Defaults):**
  - Online & idle: every 15–30 seconds.
  - Active ride: every 5–15 seconds.
  - Stale threshold: 45–60 seconds (configurable via `service_settings`).
- **Spatial Indexing:** `GIST` index on `rider_locations(location)` plus a supporting index on `updated_at`.
- **Realtime Delivery & Access Control:**
  - Location data is strictly private. A rider can only write their own location.
  - A regular user can ONLY read/subscribe to the location of the rider currently assigned to their **active** booking (`accepted`, `arrived_at_pickup`, `in_progress`). Once the ride completes or cancels, access terminates immediately.
  - Administrators can read active rider locations for operational monitoring.
  - Realtime updates flow via Supabase Realtime (either RLS-protected Realtime Broadcast private channels scoped to `booking:<booking_id>` or RLS-enforced Postgres Changes on a booking-scoped location projection).

### 5.5 Rider Subscriptions & Payments (Razorpay)

- **Model:** Recurring monthly NGO platform subscription per rider via **Razorpay Subscriptions** (not per-ride commission).
- **Trust Boundary:** Frontend/mobile checkout callbacks are **never trusted** to activate or renew subscriptions.
- **Webhook Processing:**
  - Dedicated Supabase Edge Function (`razorpay-webhook`) verifies `X-Razorpay-Signature` using HMAC-SHA256 against the server-side webhook secret before parsing state changes.
  - Stores every processed `event_id` (or unique Razorpay event/payment key) in a webhook idempotency table so duplicate retries are safely ignored with HTTP 200.
  - Synchronizes local `rider_subscriptions` and `subscription_payments` tables across Razorpay lifecycle events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, and payment failure events.
- **Reconciliation:** Server-side verification endpoint/job can fetch subscription status directly from Razorpay API if webhook delivery is delayed, using the same idempotent state updater.

### 5.6 Blood Donation & Public Enquiry Pipelines

- Public website forms (**Rider Application**, **Blood Donor Registration/Enquiry**, **Blood Requirement Request**, **Contact Enquiry**) must work without requiring user login.
- **Abuse & Spam Protection:** Do NOT expose open anonymous `INSERT` RLS policies directly on core tables without protection. Public submissions route through dedicated Edge Functions that:
  1. Validate payload strictly with Zod schemas from `@workspace/shared`.
  2. Verify an anti-bot token (e.g., Cloudflare Turnstile, bypassable only in local/test mode via explicit env flag).
  3. Enforce IP/phone-based rate limiting via PostgreSQL rate-limit counters.
  4. Insert sanitized records using the service role inside the Edge Function and trigger relevant admin/donor notifications.

### 5.7 Push Notifications (FCM)

- Device FCM tokens are registered per authenticated user/device in `device_tokens` (handling multi-device login and token rotation/invalidation).
- Outbound notifications are dispatched from Supabase Edge Functions using Firebase Cloud Messaging HTTP v1 API (OAuth2 service account stored exclusively in Supabase secrets).
- **Failure Tolerance:** FCM delivery failures must NEVER roll back a committed booking, acceptance, or payment transaction. Notification attempts are logged (with status/error) so failures are observable and retryable without blocking core operations.

### 5.8 Public Monetary Donations & 80G Receipts (Razorpay Orders)

- **Model:** One-time public donations (preset amounts or custom amount in paise) processed via **Razorpay Orders**—separate from recurring rider subscriptions.
- **80G Tax Certificate Support:**
  - Donors choose between donating **with an 80G certificate** (`requires_80g = true`) or **without an 80G certificate** (`requires_80g = false`).
  - If `requires_80g = true`, the backend strictly validates donor legal name, valid 10-character Indian PAN, full postal address, and email/phone before order creation.
  - If `requires_80g = false`, donors can contribute anonymously or with minimal contact details without providing PAN or address.
- **Trust Boundary & Receipt Issuance:**
  - Frontend checkout handlers never mark a donation paid.
  - `razorpay-webhook` verifies `X-Razorpay-Signature`, deduplicates via `webhook_events`, marks the donation `captured`, and atomically generates an immutable receipt number (`DF-80G-YYYY-NNNNNN` or `DF-DON-YYYY-NNNNNN`).

### 5.9 Emergency Blood Request Alerts (FCM Push + SMS)

- When an urgent/emergency blood request (e.g., urgency `urgent`/`critical` or `needed_by` within 24 hours) is submitted, the backend queries eligible registered accounts/donors matching the requested `blood_group` (respecting availability, opt-in preferences, and the 90-day post-donation cooldown).
- Matched recipients receive **both**:
  1. **FCM push notification** on registered mobile devices, and
  2. **Emergency SMS text message** via `supabase/functions/_shared/sms.ts` (using the configured Indian SMS gateway such as MSG91/Twilio, safely stubbed when `APP_ENV=local`).
- Delivery outcomes for both channels (`fcm_status` and `sms_status`) are recorded per notification row, and `blood_requests.broadcast_sent_at` prevents accidental duplicate blasts.

---

## 6. Cross-Cutting Architecture & Non-Functional Standards

### 6.1 Security Invariants

1. **RLS Everywhere:** Row Level Security MUST be enabled on every table in the `public` schema. Default posture is **deny all**; every `SELECT`, `INSERT`, `UPDATE`, `DELETE` requires an explicit policy.
2. **Zero Client Secret Exposure:** `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secret keys, Razorpay webhook secrets, and FCM private keys MUST NEVER appear in client bundles, migrations, seed files, or committed `.env` files.
3. **Private Document Storage:** Rider KYC/license/vehicle documents live in a **private** Supabase Storage bucket (`rider-documents`). Access is granted only via strict Storage RLS policies or short-lived signed URLs for the owning rider and authorized admins.
4. **Input Validation:** Every Edge Function and RPC validates inputs (types, bounds, coordinate ranges, enum values, string lengths) before touching the database.
5. **Audit Logging:** All administrative mutations (rider approval/rejection/suspension, manual dispatch/reassignment, fare dispute resolution, settings changes, blood request status updates) write an immutable record to `audit_logs` capturing `actor_id`, `action`, `entity_type`, `entity_id`, `before_state`, `after_state`, `reason`, and `created_at`.

### 6.2 Reliability, Concurrency & Idempotency

- **Idempotency Keys:** Client-initiated mutations with side effects (booking creation, subscription initiation, fare change requests) accept an optional `Idempotency-Key` header / parameter stored in an idempotency table to safely absorb mobile network retries.
- **Webhook Idempotency:** Razorpay webhooks deduplicate strictly by unique provider event ID inside a database transaction.
- **Deterministic Locking:** Multi-row RPC transactions acquire locks in consistent table/ID order to eliminate deadlocks.
- **Database Constraints:** Business invariants (non-negative fares, valid lat/lng ranges, one active booking per rider via partial unique index, valid enum transitions) are enforced at the PostgreSQL schema level—not solely in application code.

### 6.3 Environments & Configuration

Three isolated environments are supported:

- **Local (`local`):** Supabase CLI Docker stack (`supabase start`), local Postgres/PostGIS, local Edge Functions runtime, deterministic `seed.sql`, test/mock modes for external providers (Razorpay, FCM, Turnstile).
- **Staging (`staging`):** Hosted Supabase staging project, Razorpay Test Mode, Firebase staging project.
- **Production (`production`):** Hosted Supabase production project, Razorpay Live Mode, Firebase production project, automated daily backups & Point-in-Time Recovery (PITR) configured in Phase 10.

All database schema changes flow strictly via forward-only timestamped SQL files in `supabase/migrations/`. Manual dashboard schema edits in staging/production are forbidden.

---

## 7. Spec-Driven Workflow & Conflict Resolution

Every backend phase follows this mandatory execution loop:

1. Read `AGENTS.md`, `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, the active `specs/phase-XX-*.md`, and `tasks/phase-XX.md`.
2. Implement one task at a time in dependency order.
3. Run automated verification (migrations reset, type generation, typecheck, lint, automated tests) after each task.
4. Update `tasks/phase-XX.md` status upon verified completion.
5. **Conflict Rule:** If implementation exposes a contradiction or technical flaw in a specification or architecture doc, STOP and document the resolution in `docs/decisions/` and update the affected spec—never silently deviate from the agreed architecture.
