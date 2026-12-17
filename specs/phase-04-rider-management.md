# Phase 4 Specification — Rider Management, Applications, Documents & Eligibility

> **Historical baseline · Phase 04.** Extend onboarding, primary vehicles and calendar eligibility in 12–14. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 04 of 10  
> **Status:** Ready for Implementation (Revised per ADR-006)  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b Complete; `docs/architecture.md` (§5.1, §5.2, §5.5, §5.6), `docs/database-design.md` (§3.2, §3.3, §4, §5), `docs/api-contracts.md` (§5 Phase 4), `docs/decisions/001–006`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete end-to-end backend lifecycle for ambulance riders:

1. **Unauthenticated Public Website Applications** protected by reusable Cloudflare Turnstile verification and PostgreSQL-backed rate limiting (reused in Phases 5 and 9).
2. **Authenticated Mobile In-App Rider Applications** atomically creating/updating `rider_applications` and `riders` records.
3. **Private KYC Document Registration** validating strict ownership paths in the private `rider-documents` Storage bucket.
4. **Rider Profile Self-Service & Online/Offline Availability Controls** enforcing server-side approval, **cash-ride commission dues cap (`unpaid_cash_rides_count < max_unpaid_cash_rides` & `NOT is_dues_blocked`)**, and GPS location freshness/service-area gates.
5. **Centralized Server-Side Rider Eligibility Evaluation** encapsulating all 6 dispatch eligibility rules so Phase 6 automated matching reuses one canonical SQL source of truth.
6. **Audited Admin Rider Operations** covering application approval/rejection (including linking public web applications to registered accounts), document verification/rejection, and rider suspension/reactivation.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–3b migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **No Forbidden Infrastructure:** Rate limiting MUST use PostgreSQL (`public.rate_limits`) — never Redis or external limiters.
4. **Canonical Error Envelopes & Codes:** Use strictly the 22 canonical error codes in `@workspace/shared` and `supabase/functions/_shared/error-codes.ts` (including `COMMISSION_DUES_LIMIT_REACHED`).
5. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.

---

## 3. Scope

### 3.1 In Scope

1. **Reusable Public-Form Infrastructure (`supabase/functions/_shared/` + SQL):**
   - SQL RPC `public.check_and_increment_rate_limit(p_bucket_key, p_window_seconds, p_max_requests)` (`service_role` only).
   - `supabase/functions/_shared/turnstile.ts` (`verifyTurnstileToken(req)` honoring `isTurnstileBypassEnabled()` strictly in `APP_ENV=local`).
   - `supabase/functions/_shared/rate-limit.ts` (`enforceRateLimit(...)` with IP hashing and `RATE_LIMIT_EXCEEDED` mapping).
2. **Public Website Rider Application Edge Function (`public-rider-application`):**
   - Unauthenticated `POST /functions/v1/public-rider-application` protected by Turnstile + IP/phone rate limits.
3. **Authenticated In-App Rider Application (`rider-apply` Edge Function + `submit_rider_application` RPC):**
   - Authenticated `POST /functions/v1/rider-apply` validating payload with Zod and calling atomic `public.submit_rider_application(...)` RPC.
4. **Rider Document Metadata Registration RPC (`register_rider_document`):**
   - Validates path ownership (`{auth.uid()}/{document_type}/...`), MIME type, and file size (`<= 5 MiB`).
5. **Rider Profile Self-Service RPC (`update_my_rider_profile`):**
   - Allows non-suspended riders to update safe vehicle/contact fields without touching protected columns.
6. **Rider Online/Offline & Centralized Eligibility RPCs:**
   - `public.set_rider_online_status(p_is_online boolean)` enforcing all online prerequisites server-side (including `COMMISSION_DUES_LIMIT_REACHED`).
   - `public.is_rider_dispatch_eligible(p_rider_id uuid)` (reusable boolean SQL helper for Phase 6).
   - `public.get_rider_eligibility_status(p_rider_id uuid DEFAULT NULL)` returning granular eligibility breakdown plus live dues counters (`unpaid_cash_rides_count`, `max_unpaid_cash_rides`, `commission_due_paise`).
7. **Admin Rider Management RPCs (All Writing `audit_logs`):**
   - `public.admin_review_rider_application(p_application_id, p_decision, p_reason, p_linked_user_id)`
   - `public.admin_verify_rider_document(p_document_id, p_status, p_reason)`
   - `public.admin_set_rider_status(p_rider_id, p_approval_status, p_reason)`
8. **Shared Schemas (`@workspace/shared`):**
   - `packages/shared/src/schemas/rider.ts` exporting Zod schemas and inferred types for all Phase 4 contracts.
9. **Automated Unit & Integration Tests:**
   - Shared Zod schema unit tests, Deno unit tests for `turnstile.ts` and `rate-limit.ts`, and end-to-end integration tests verifying all authorization, dues-cap, location freshness, rate-limit, and audit log behaviors.

### 3.2 Explicit Out of Scope

- Razorpay Orders for online ride payments, rider commission settlements, and public 80G donations (**Phase 5**; tests in Phase 4 may seed `riders.unpaid_cash_rides_count`, `commission_due_paise`, and `is_dues_blocked` via `service_role` to verify dues blocking).
- Per-km fare estimation, ambulance booking creation, PostGIS nearest-rider wave dispatch, or `pg_cron` expiration (**Phase 6**).
- `upsert_rider_location` mobile GPS ping RPC and cash-ride commission posting on ride completion (**Phase 7**; tests in Phase 4 may seed `rider_locations` via `service_role`).
- FCM push notifications (**Phase 9**).

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;`, revoke `EXECUTE` from `PUBLIC` and `anon`, and raise structured `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 `public.check_and_increment_rate_limit(p_bucket_key text, p_window_seconds integer, p_max_requests integer)`

- **Grants:** `service_role` ONLY (`PUBLIC`, `anon`, `authenticated` revoked).
- **Validation:** Reject empty `p_bucket_key`, `p_window_seconds <= 0`, or `p_max_requests <= 0` with `[VALIDATION_ERROR]`.
- **Behavior:**
  - Computes fixed window boundary: `v_window_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)`.
  - Atomically upserts into `public.rate_limits (bucket_key, window_start, request_count)` incrementing `request_count` on conflict.
  - Returns JSONB: `{ "allowed": v_count <= p_max_requests, "current_count": v_count, "limit": p_max_requests, "retry_after_seconds": greatest(1, ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds) - now())))::int) }`.

### 4.2 `public.submit_rider_application(...)`

Parameters: `p_full_name`, `p_phone`, `p_email DEFAULT NULL`, `p_city_area`, `p_vehicle_number`, `p_vehicle_type`, `p_vehicle_model DEFAULT NULL`, `p_driving_license_number`, `p_emergency_contact_phone DEFAULT NULL`, `p_experience_years smallint DEFAULT NULL`, `p_notes DEFAULT NULL`.

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Validate required non-empty strings, E.164 phone(s), `p_vehicle_type IN ('basic_life_support', 'advanced_life_support', 'patient_transport')`, and `p_experience_years` in `0..60`.
  - Lock existing `public.riders` row (if any) for `auth.uid()` `FOR UPDATE`:
    - `approval_status = 'approved'` -> `[CONFLICT] Rider account is already approved.`
    - `approval_status = 'suspended'` -> `[FORBIDDEN] Suspended riders cannot reapply.`
  - Existing `pending` `rider_applications` row for `auth.uid()` -> `[CONFLICT] A pending rider application already exists.`.
- **Behavior:**
  - Normalizes `vehicle_number` and `driving_license_number` (`upper(trim(...))`), `email` (`NULLIF(lower(trim(...)), '')`).
  - Inserts `public.rider_applications` (`user_id = auth.uid()`, `source = 'mobile_app'`, `status = 'pending'`).
  - Sets `app.bypass_column_guard = 'on'` locally and upserts `public.riders` (`user_id = auth.uid()`, `application_id = new_app.id`, `approval_status = 'pending'`, `is_online = false`, vehicle/license/contact fields).
  - Returns JSONB `{ "application": <row>, "rider": <row> }`.

### 4.3 `public.register_rider_document(p_document_type public.rider_document_type, p_storage_path text, p_mime_type text, p_file_size_bytes integer)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]`, `[ACCOUNT_SUSPENDED]`, existing `riders` row required (`[NOT_FOUND]`), `approval_status <> 'suspended'` (`[FORBIDDEN]`).
  - `p_storage_path` MUST match `auth.uid()::text || '/' || p_document_type::text || '/%'` and MUST NOT contain `'..'` or leading `'/'`; else `[FORBIDDEN]`.
  - `p_mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')` and `p_file_size_bytes BETWEEN 1 AND 5242880`; else `[VALIDATION_ERROR]`.
- **Behavior:** Inserts into `public.rider_documents` (`verification_status = 'pending'`), raising `[CONFLICT]` on duplicate `storage_path`, and returns row as JSONB.

### 4.4 `public.update_my_rider_profile(p_vehicle_number DEFAULT NULL, p_vehicle_type DEFAULT NULL, p_vehicle_model DEFAULT NULL, p_driving_license_number DEFAULT NULL, p_emergency_contact_phone DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:** Active authenticated rider (`approval_status <> 'suspended'`). Updates ONLY safe vehicle/contact fields; never touches approval, online, or commission dues columns. Returns updated `riders` row as JSONB.

### 4.5 `public.get_rider_eligibility_status(p_rider_id uuid DEFAULT NULL)` & `public.is_rider_dispatch_eligible(p_rider_id uuid)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization for `get_rider_eligibility_status`:**
  - `p_rider_id IS NULL` resolves caller's own `riders.id` (`[NOT_FOUND]` if none).
  - Querying another rider's eligibility requires `public.auth_is_admin()` (or `service_role`), else `[FORBIDDEN]`.
- **Canonical 6 Eligibility Checks (Evaluated Against `service_settings` `id = 1`):**
  1. `account_active`: linked `profiles.account_status = 'active'`
  2. `rider_approved`: `riders.approval_status = 'approved'`
  3. `is_online`: `riders.is_online = true`
  4. `within_cash_dues_limit`: `riders.is_dues_blocked = false AND riders.unpaid_cash_rides_count < settings.max_unpaid_cash_rides`
  5. `no_active_booking`: NOT EXISTS row in `bookings` where `assigned_rider_id = r.id AND status IN ('accepted', 'arrived_at_pickup', 'in_progress')`
  6. `location_fresh` & `within_service_area`:
     - `location_fresh`: EXISTS row in `rider_locations` for `r.id` where `updated_at >= now() - make_interval(secs => settings.location_stale_seconds)`
     - `within_service_area`: location is inside `settings.service_polygon` (if non-null via `extensions.ST_Covers(settings.service_polygon, rl.location)`) OR within `extensions.ST_DWithin(rl.location, settings.service_center, settings.service_radius_meters)`
- **Return Shape (`get_rider_eligibility_status`):**
  ```json
  {
    "rider_id": "uuid",
    "is_eligible": true,
    "checks": {
      "account_active": true,
      "rider_approved": true,
      "is_online": true,
      "within_cash_dues_limit": true,
      "no_active_booking": true,
      "location_fresh": true,
      "within_service_area": true
    },
    "dues_summary": {
      "unpaid_cash_rides_count": 0,
      "max_unpaid_cash_rides": 5,
      "commission_due_paise": 0,
      "is_dues_blocked": false
    },
    "blocking_reasons": []
  }
  ```

### 4.6 `public.set_rider_online_status(p_is_online boolean)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[VALIDATION_ERROR]` if `p_is_online IS NULL`.
  - Lock caller's `public.riders` row `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - If `p_is_online = false`: sets `is_online = false` and returns `{ "rider_id", "is_online": false, "last_online_at" }`.
  - If `p_is_online = true`: check in deterministic priority order:
    1. `profiles.account_status <> 'active'` -> `[ACCOUNT_SUSPENDED]`
    2. `riders.approval_status <> 'approved'` -> `[RIDER_NOT_APPROVED]`
    3. `riders.is_dues_blocked = true OR riders.unpaid_cash_rides_count >= settings.max_unpaid_cash_rides` -> `[COMMISSION_DUES_LIMIT_REACHED]`
    4. Missing or stale `rider_locations` (`updated_at < now() - make_interval(secs => settings.location_stale_seconds)`) -> `[RIDER_LOCATION_STALE]`
    5. Location outside configured city service area -> `[OUT_OF_SERVICE_AREA]`
  - Updates `is_online = true`, `last_online_at = now()`, and returns `{ "rider_id", "is_online": true, "last_online_at" }`.

### 4.7 `public.admin_review_rider_application(p_application_id uuid, p_decision public.rider_approval_status, p_reason text DEFAULT NULL, p_linked_user_id uuid DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Rules:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - `p_decision IN ('approved', 'rejected')`; mandatory non-empty `p_reason` on `'rejected'`.
  - Locks `rider_applications` `FOR UPDATE` (`[NOT_FOUND]`); requires `status = 'pending'` (`[INVALID_STATE_TRANSITION]`).
  - Resolves `v_target_user_id := COALESCE(application.user_id, p_linked_user_id)`; rejects relinking an already-owned application to a different user (`[VALIDATION_ERROR]`).
  - Approving an unlinked public application requires `p_linked_user_id` pointing to an existing active profile (`[VALIDATION_ERROR]` / `[NOT_FOUND]` / `[ACCOUNT_SUSPENDED]`).
  - Upserts `riders` (`approval_status = 'approved'`) on approval or marks existing `riders` row `rejected` + `is_online = false` on rejection.
  - Writes immutable `audit_logs` (`rider.application_approved` / `rider.application_rejected`).

### 4.8 `public.admin_verify_rider_document(p_document_id uuid, p_status public.document_verification_status, p_reason text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Rules:** Active Admin only; `p_status IN ('verified', 'rejected')`; mandatory reason on `'rejected'`; idempotent if unchanged (`updated: false`, no duplicate audit row); writes `audit_logs` (`rider.document_reviewed`).

### 4.9 `public.admin_set_rider_status(p_rider_id uuid, p_approval_status public.rider_approval_status, p_reason text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Rules:** Active Admin only; `p_approval_status IN ('approved', 'suspended')`; mandatory reason on `'suspended'`; blocks approving a rider whose linked profile is suspended/deactivated (`[ACCOUNT_SUSPENDED]`); forces `is_online = false` on suspension; idempotent if unchanged; writes `audit_logs` (`rider.status_updated`).

---

## 5. Edge Function Contracts & Shared Utilities

### 5.1 Reusable `_shared` Utilities (`supabase/functions/_shared/`)

1. **`turnstile.ts`:**
   - `verifyTurnstileToken(req)`: skips ONLY when `isTurnstileBypassEnabled()` is `true` (`APP_ENV === 'local' && TURNSTILE_BYPASS === 'true'`); otherwise verifies `X-Turnstile-Token` via Cloudflare siteverify, throwing `AppError('TURNSTILE_FAILED', ...)`.
2. **`rate-limit.ts`:**
   - `extractClientIp(req)`, `hashRateLimitIdentifier(value)` (SHA-256 hex), and `enforceRateLimit(serviceClient, { scope, identifier, maxRequests, windowSeconds })` calling `check_and_increment_rate_limit` and throwing `AppError('RATE_LIMIT_EXCEEDED', ..., { retry_after_seconds })`.

### 5.2 Edge Function: `POST /functions/v1/public-rider-application`

- `supabase/config.toml`: `[functions.public-rider-application] verify_jwt = false`.
- Pipeline: `createEdgeHandler({ methods: ['POST'] })` -> `verifyTurnstileToken(req)` -> IP rate limit (`5 / 900s`, env-overridable via `PUBLIC_FORM_RATE_LIMIT_MAX`) -> Zod validation + Indian phone normalization -> per-phone rate limit (`3 / 3600s`) -> pending-phone duplicate check (`409 CONFLICT`) -> `serviceClient` insert (`source = 'public_web'`, `user_id = null`) -> HTTP `201` `{ application_id, status: 'pending', created_at }`.

### 5.3 Edge Function: `POST /functions/v1/rider-apply`

- `supabase/config.toml`: `[functions.rider-apply] verify_jwt = false` (enforces JWT in handler via `requireAuthenticatedUser(req)` for canonical `401 AUTH_REQUIRED`).
- Pipeline: `createEdgeHandler({ methods: ['POST'] })` -> `requireAuthenticatedUser(req)` -> Zod validation -> `userClient.rpc('submit_rider_application', ...)` -> HTTP `201`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/rider.ts` and export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `RIDER_VEHICLE_TYPES = ['basic_life_support', 'advanced_life_support', 'patient_transport'] as const` (in `constants/domain.ts`).
- `riderVehicleTypeSchema`, `publicRiderApplicationSchema`, `inAppRiderApplicationSchema`, `registerRiderDocumentSchema`, `updateMyRiderProfileSchema`, `setRiderOnlineStatusSchema`, `riderEligibilityStatusSchema`, `adminReviewRiderApplicationSchema`, `adminVerifyRiderDocumentSchema`, `adminSetRiderStatusSchema` + inferred types.

---

## 7. Security, Error Scenarios & Edge Cases

| Scenario                                                                                                                                 | Expected Behavior                                                                          |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| Public web submits rider application without Turnstile token (bypass disabled)                                                           | `403 TURNSTILE_FAILED`                                                                     |
| Public web exceeds rate limit window                                                                                                     | `429 RATE_LIMIT_EXCEEDED` with `details.retry_after_seconds`                               |
| Public web submits second pending application with same phone                                                                            | `409 CONFLICT`                                                                             |
| Regular user calls any `admin_*` rider RPC                                                                                               | `403 FORBIDDEN`                                                                            |
| Rider calls `register_rider_document` with another UID prefix or `../`                                                                   | `403 FORBIDDEN`                                                                            |
| Unapproved rider calls `set_rider_online_status(true)`                                                                                   | `403 RIDER_NOT_APPROVED`                                                                   |
| Approved rider with `is_dues_blocked = true` OR `unpaid_cash_rides_count >= max_unpaid_cash_rides` calls `set_rider_online_status(true)` | `403 COMMISSION_DUES_LIMIT_REACHED`                                                        |
| Approved rider under dues cap with stale (>60s) or missing GPS calls `set_rider_online_status(true)`                                     | `409 RIDER_LOCATION_STALE`                                                                 |
| Approved rider under dues cap with fresh GPS outside city service radius calls `set_rider_online_status(true)`                           | `400 OUT_OF_SERVICE_AREA`                                                                  |
| Approved rider under dues cap (e.g., 4 of 5 unpaid cash rides) with fresh in-area GPS calls `set_rider_online_status(true)`              | Succeeds (`is_online = true`, `is_eligible = true`)                                        |
| Admin approves unlinked public application without `p_linked_user_id`                                                                    | `400 VALIDATION_ERROR`                                                                     |
| Admin approves public application WITH `p_linked_user_id`                                                                                | Links application, creates approved `riders` row, writes `audit_logs`                      |
| Admin suspends online rider                                                                                                              | Sets `approval_status = 'suspended'`, forces `is_online = false`, writes `audit_logs`      |
| Re-applying after previous application was `rejected`                                                                                    | Allowed; creates new `pending` application and resets `riders.approval_status = 'pending'` |
| Calling `check_and_increment_rate_limit` as `anon` or `authenticated`                                                                    | Permission denied                                                                          |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–4 migrations cleanly with zero SQL errors.
2. `pnpm db:types` regenerates `database.types.ts` including all Phase 4 RPC signatures.
3. `@workspace/shared` exports `rider.ts` schemas/types and `RIDER_VEHICLE_TYPES`, passing typecheck and unit tests.
4. `deno check` passes on all `supabase/functions/_shared/*.ts`, `public-rider-application/index.ts`, and `rider-apply/index.ts`.
5. Deno unit tests pass for `turnstile.ts` and `rate-limit.ts`.
6. Integration tests (`supabase/tests/integration/rider_management.test.ts`) verify every scenario in Section 7 against live local Supabase + served Edge Functions.
7. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
