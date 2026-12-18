# Phase 9 Specification — Blood Donation, Public Enquiries, Emergency SMS + Push Broadcasts & FCM Notifications

> **Follow-up:** donation photo proof before `fulfilled` is proposed in [Phase 09b](phase-09b-blood-donation-proof.md) ([ADR-013](../docs/decisions/013-blood-donation-proof.md)).

> **Historical baseline · Phase 09.** Extend delivery for requests and reminders in 15–18. Preserve blood and SMS behavior. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 09 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b, Phase 4, Phase 5, Phase 6, Phase 7, Phase 8 Complete; `docs/architecture.md` (§5.6, §5.7, §5.9), `docs/database-design.md` (§3.7, §3.8, §4.2), `docs/api-contracts.md` (§5 Phase 9), `docs/decisions/004`, `docs/decisions/005`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete blood donation registry, emergency blood broadcast engine (dual-channel **FCM push + emergency SMS**), public contact enquiry pipeline, FCM device-token lifecycle, and non-blocking operational push notifications across the platform:

1. **Public & Authenticated Blood Donor Registration (`public-blood-donor-register`):** Turnstile- and rate-limit-protected registration supporting both public website donors and logged-in app users, with blood-group validation, age eligibility (18–65), and 90-day donation cooldown awareness.
2. **Emergency Blood Requirement Requests & Dual-Channel Broadcast (`public-blood-request`, `admin-broadcast-blood-request`):** Public or authenticated submission of blood requests; when urgent/critical or needed within 24 hours (and `service_settings.auto_broadcast_blood_requests = true`), automatically resolves eligible opted-in registered users/donors and dispatches **both** an FCM push notification and an emergency SMS text message while recording delivery outcomes and preventing duplicate blasts.
3. **Public Contact Enquiries (`public-contact-enquiry`):** Turnstile- and rate-limit-protected general NGO enquiry submission.
4. **Audited Admin Blood & Enquiry Management (`admin_update_blood_request`, `admin_update_blood_donor`, `admin_update_contact_enquiry`, `admin_search_blood_donors`):** Blood-group/availability/area filtering and audited status management.
5. **FCM Device Token Lifecycle & Notification Delivery (`register_device_token`, `deactivate_device_token`, `mark_notifications_read`, `dispatch-notification`, `_shared/fcm.ts`, `_shared/sms.ts`, `_shared/notifications.ts`):** Secure multi-device FCM token registration, automatic deactivation of unregistered FCM tokens, strict local-only mock modes (`FCM_MOCK_MODE`, `SMS_MOCK_MODE`), and non-blocking push notification wiring into existing ride/dispatch/fare Edge Functions.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–8 migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **Failure-Tolerance Invariant:** FCM push or SMS gateway failures MUST **NEVER** roll back or fail a committed booking, offer response, ride transition, fare change, or blood request insert. External delivery errors are captured on `public.notifications` (`fcm_status = 'failed'`, `fcm_error`, `sms_status = 'failed'`, `sms_error`) and logged cleanly.
4. **Strict Mock-Mode Safety:** `isFcmMockModeEnabled()` and `isSmsMockModeEnabled()` MUST return `true` **ONLY** when `APP_ENV === 'local'` AND their respective env flag (`FCM_MOCK_MODE=true` / `SMS_MOCK_MODE=true`) is set. Outside `APP_ENV === 'local'`, both MUST unconditionally return `false`.
5. **Canonical Error Codes Only:** Use strictly the 22 canonical error codes in `@workspace/shared` and `supabase/functions/_shared/error-codes.ts`.
6. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.
7. **Blood Donor & Broadcast Security Hardening:**
   - `public.blood_donors` enforces a `BEFORE UPDATE` column-guard trigger (`guard_blood_donor_protected_columns`) preventing clients from modifying `user_id` or `is_verified` directly via PostgREST.
   - `public-blood-donor-register` blocks unauthenticated overwrites of admin-verified (`is_verified = true`) donor rows (`403 FORBIDDEN`), requires matching verified `auth.user.phone` before linking an existing anonymous donor row to an authenticated account (`409 CONFLICT`), and resets `is_verified = false` if identity fields (`full_name`, `phone`, `blood_group`, `age`) change.
   - `broadcastEmergencyBloodAlert` atomically claims `blood_requests.broadcast_sent_at` via `claim_blood_request_broadcast(...)` (`FOR UPDATE`) prior to external FCM/SMS I/O to eliminate concurrent duplicate broadcasts, and rejects/sanitizes URLs and control characters in broadcast text fields (`requester_name`, `patient_name`, `hospital_name`).

---

## 3. Scope

### 3.1 In Scope

1. **Database RPCs (Forward Migrations 1 & 2):**
   - `public.register_device_token(p_fcm_token, p_platform, p_device_id)`
   - `public.deactivate_device_token(p_fcm_token)`
   - `public.mark_notifications_read(p_notification_ids uuid[] DEFAULT NULL)`
   - `public.resolve_blood_request_alert_recipients(p_request_id uuid, p_include_general_app_users boolean DEFAULT true, p_limit integer DEFAULT 500)` (`service_role` only)
   - `public.admin_search_blood_donors(p_blood_group, p_city_area, p_only_available, p_only_eligible_cooldown, p_only_verified, p_page, p_page_size)`
   - `public.admin_update_blood_donor(p_donor_id, p_is_verified, p_is_available, p_last_donated_on, p_notes)`
   - `public.admin_update_blood_request(p_request_id, p_status, p_admin_notes)`
   - `public.admin_update_contact_enquiry(p_enquiry_id, p_status)`
2. **Shared Notification, FCM & SMS Runtime (`supabase/functions/_shared/`):**
   - Update `supabase/functions/_shared/env.ts` with `isFcmMockModeEnabled()` and `isSmsMockModeEnabled()`.
   - `supabase/functions/_shared/fcm.ts` — Firebase Cloud Messaging HTTP v1 client (Google Service Account RS256 JWT -> OAuth2 access token exchange via Web Crypto, invalid/unregistered token detection, local mock mode).
   - `supabase/functions/_shared/sms.ts` — SMS gateway adapter supporting Twilio / MSG91 HTTP APIs (configured via server env vars, local mock mode).
   - `supabase/functions/_shared/notifications.ts` — Centralized `sendUserNotification(...)` and `broadcastEmergencyBloodAlert(...)` helper inserting `public.notifications`, dispatching FCM + optional SMS, updating `fcm_status` / `sms_status`, deactivating dead FCM tokens, and never throwing into core request handlers when called with best-effort wrapper.
   - Update `supabase/.env.example` with SMS & mock-mode placeholders.
3. **Five New Edge Functions:**
   - `POST /functions/v1/public-blood-donor-register` (Public or Auth + Turnstile + Rate Limit)
   - `POST /functions/v1/public-blood-request` (Public or Auth + Turnstile + Rate Limit + Auto Emergency Broadcast)
   - `POST /functions/v1/admin-broadcast-blood-request` (Admin Only + Audited)
   - `POST /functions/v1/public-contact-enquiry` (Public + Turnstile + Rate Limit)
   - `POST /functions/v1/dispatch-notification` (Internal `service_role` Only)
4. **Non-Blocking Notification Wiring in Existing Edge Functions:**
   - Wire best-effort `sendUserNotification` calls (after RPC commit, never blocking or failing the HTTP response) into:
     - `create-booking` (notify `offered_rider_user_ids` of new ambulance offer)
     - `respond-booking-offer` (notify booking user on `accept`; notify Wave N riders if rejection triggered escalation)
     - `cancel-booking` (notify counterparty)
     - `admin-assign-rider` (notify booking user, newly assigned rider, and previously assigned rider if reassigned)
     - `update-ride-status` (notify booking user on `arrived_at_pickup`, `in_progress`, `completed`; notify rider if `is_dues_blocked` triggered)
     - `request-fare-change` (notify `booking_user_id`)
     - `respond-fare-change` (notify `rider_user_id`)
5. **`@workspace/shared` Blood & Notification Contracts:**
   - `packages/shared/src/schemas/blood-notifications.ts` exporting all Phase 9 Zod schemas and inferred TypeScript types.
6. **Automated Unit & Integration Tests:**
   - Shared schema unit tests (`blood-notifications-schemas.test.ts`).
   - Deno unit tests (`fcm_sms_notifications.test.ts`) verifying strict mock-mode env guards, FCM HTTP v1 error/unregistered token classification, SMS provider formatting/error handling, and failure isolation.
   - End-to-end integration test suite (`supabase/tests/integration/blood_and_notifications.test.ts`).

### 3.2 Explicit Out of Scope

- Admin analytics aggregations and cross-entity operational reports (**Phase 10**).
- Mobile push permission setup and notification deep-link routing in Expo (**Frontend — frozen**).
- WhatsApp Business API or email SMTP blasts (v1 uses strictly FCM HTTP v1 + SMS per ADR-005).

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;`, revoke `EXECUTE` from `PUBLIC` and `anon`, and raise deterministic `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 `public.register_device_token(p_fcm_token text, p_platform public.device_platform, p_device_id text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Validate `length(trim(COALESCE(p_fcm_token, ''))) BETWEEN 10 AND 4096` and `p_platform IS NOT NULL` (`[VALIDATION_ERROR]`).
- **Behavior:**
  - Upserts into `public.device_tokens (user_id, fcm_token, platform, device_id, is_active, last_seen_at)` using `ON CONFLICT (fcm_token) DO UPDATE SET user_id = auth.uid(), platform = EXCLUDED.platform, device_id = COALESCE(EXCLUDED.device_id, device_tokens.device_id), is_active = true, last_seen_at = now()` — cleanly reassigning a physical device's token if a different account logs in on the same phone.
  - Returns the upserted `device_tokens` row as JSONB.

### 4.2 `public.deactivate_device_token(p_fcm_token text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL` (allowed for suspended/deactivated users so logout always cleans up tokens).
  - `[VALIDATION_ERROR]` if `trim(COALESCE(p_fcm_token, '')) = ''`.
- **Behavior:**
  - Updates `public.device_tokens SET is_active = false WHERE fcm_token = trim(p_fcm_token) AND user_id = auth.uid()`.
  - Returns `{ "deactivated": <boolean> }` (idempotent; does not error if token already inactive or absent).

### 4.3 `public.mark_notifications_read(p_notification_ids uuid[] DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization:** `[AUTH_REQUIRED]` if `auth.uid() IS NULL`.
- **Behavior:**
  - If `p_notification_ids IS NULL`: marks all unread notifications (`read_at IS NULL`) for `user_id = auth.uid()` as `read_at = now()`.
  - Else: marks matching `id = ANY(p_notification_ids) AND user_id = auth.uid() AND read_at IS NULL` as `read_at = now()`.
  - Returns `{ "marked_count": <integer> }`.

### 4.4 `public.resolve_blood_request_alert_recipients(p_request_id uuid, p_include_general_app_users boolean DEFAULT true, p_limit integer DEFAULT 500)`

- **Grants:** `service_role` ONLY (`PUBLIC`, `anon`, `authenticated` revoked).
- **Validation:** `[NOT_FOUND]` if `public.blood_requests` row does not exist; clamp `p_limit` between `1` and `1000`.
- **Recipient Resolution Rules (Deterministic Priority, Zero Spam):**
  Returns JSONB array of unique active registered accounts (`user_id`, `full_name`, `phone`, `is_matching_donor`, `active_fcm_tokens` text[]) ordered by `is_matching_donor DESC, p.created_at ASC` up to `p_limit`:
  1. **Base eligibility (ALL recipients):**
     - `p.account_status = 'active'`
     - `p.blood_alert_opt_in = true`
     - `req.user_id IS NULL OR p.id <> req.user_id` (do not alert the requester themselves)
  2. **Priority 1 (`is_matching_donor = true`):**
     - Exists `blood_donors` row with `bd.user_id = p.id` AND `bd.blood_group = req.blood_group` AND `bd.is_available = true` AND `(bd.last_donated_on IS NULL OR bd.last_donated_on <= (CURRENT_DATE - 90))`.
     - Must have at least one active FCM token OR a non-null `COALESCE(p.phone, bd.phone)`.
  3. **Priority 2 (`is_matching_donor = false`, only when `p_include_general_app_users = true`):**
     - User has **NO** `blood_donors` row at all (so users who explicitly registered a _different_ blood group, marked themselves `is_available = false`, or are within the 90-day cooldown are NEVER spammed), AND
     - User has at least one active row in `public.device_tokens` (`is_active = true`, confirming they have the Dhairya Foundation mobile app).
  - Aggregates `active_fcm_tokens` per `user_id` via `COALESCE(array_agg(dt.fcm_token) FILTER (WHERE dt.is_active), ARRAY[]::text[])` and resolves `phone = COALESCE(p.phone, bd.phone)`.

### 4.5 `public.admin_search_blood_donors(p_blood_group public.blood_group DEFAULT NULL, p_city_area text DEFAULT NULL, p_only_available boolean DEFAULT NULL, p_only_eligible_cooldown boolean DEFAULT false, p_only_verified boolean DEFAULT NULL, p_page integer DEFAULT 1, p_page_size integer DEFAULT 20)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization:** Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
- **Behavior:**
  - Validates `p_page >= 1`, `p_page_size BETWEEN 1 AND 100`.
  - Filters `public.blood_donors` by exact `blood_group`, case-insensitive substring `city_area` (`ILIKE '%' || trim(p_city_area) || '%'`), `is_available`, `is_verified`, and optional 90-day cooldown (`last_donated_on IS NULL OR last_donated_on <= CURRENT_DATE - 90`).
  - Returns `{ "items": [...], "pagination": { "page", "page_size", "total", "total_pages" } }`.

### 4.6 `public.admin_update_blood_donor(p_donor_id uuid, p_is_verified boolean DEFAULT NULL, p_is_available boolean DEFAULT NULL, p_last_donated_on date DEFAULT NULL, p_notes text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization:** Active Admin or `service_role` only.
- **Validation:** `[NOT_FOUND]` if donor absent; reject future `p_last_donated_on > CURRENT_DATE` (`[VALIDATION_ERROR]`).
- **Behavior:** Updates provided fields idempotently (no duplicate audit row if unchanged), writes `audit_logs` (`action = 'blood_donor.updated'`, `entity_type = 'blood_donor'`, `entity_id = p_donor_id`), and returns `{ "donor": <row>, "updated": <boolean> }`.

### 4.7 `public.admin_update_blood_request(p_request_id uuid, p_status public.blood_request_status, p_admin_notes text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - Validate `p_request_id IS NOT NULL` and `p_status IS NOT NULL` (`[VALIDATION_ERROR]`).
  - Lock `public.blood_requests` `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - Terminal guard: once `status IN ('fulfilled', 'cancelled', 'expired')`, reject transitions to a different status with `[INVALID_STATE_TRANSITION]`.
  - Idempotent when `status` and trimmed `admin_notes` already match (`updated: false`, no duplicate `audit_logs`).
- **Behavior:**
  - Updates `status`, `admin_notes = COALESCE(NULLIF(trim(p_admin_notes), ''), blood_requests.admin_notes)`, `handled_by = v_actor_id`.
  - Writes `audit_logs` (`action = 'blood_request.status_updated'`, `entity_type = 'blood_request'`, `entity_id = p_request_id`).
  - Returns `{ "blood_request": <row>, "updated": true }`.

### 4.8 `public.admin_update_contact_enquiry(p_enquiry_id uuid, p_status text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:** Active Admin only; `p_status IN ('open', 'responded', 'closed')` (`[VALIDATION_ERROR]`); lock `contact_enquiries` `FOR UPDATE` (`[NOT_FOUND]`); reject reopening `'closed'` to another status (`[INVALID_STATE_TRANSITION]`).
- **Behavior:** Updates `status`, `handled_by = v_actor_id`, writes `audit_logs` (`action = 'contact_enquiry.status_updated'`), idempotent when unchanged, returns `{ "enquiry": <row>, "updated": <boolean> }`.

---

## 5. Edge Function Utilities & Endpoint Contracts

### 5.1 Shared Notification, FCM & SMS Runtime (`supabase/functions/_shared/`)

1. **`env.ts` (Update):**
   - `isFcmMockModeEnabled(): boolean` — `true` ONLY when `getAppEnv() === 'local' && Deno.env.get('FCM_MOCK_MODE') === 'true'`; always `false` in `staging`/`production`.
   - `isSmsMockModeEnabled(): boolean` — `true` ONLY when `getAppEnv() === 'local' && Deno.env.get('SMS_MOCK_MODE') === 'true'`; always `false` in `staging`/`production`.
2. **`fcm.ts`:**
   - `sendFcmToTokens(tokens: string[], payload: { title: string; body: string; data?: Record<string, string> })`:
     - If `tokens.length === 0`: returns `{ status: 'skipped', sentCount: 0, failedCount: 0, invalidTokens: [], error: null }`.
     - If `isFcmMockModeEnabled()`:
       - Any token starting with `'invalid_mock_'` is classified in `invalidTokens` (enabling deterministic automated testing of dead-token deactivation!).
       - Any token starting with `'fail_mock_'` simulates a transient FCM error.
       - All other tokens succeed deterministically without external network calls.
     - Otherwise authenticates with Google OAuth2 (`https://oauth2.googleapis.com/token`) using RS256 JWT signed via Web Crypto from `FCM_CLIENT_EMAIL` + `FCM_PRIVATE_KEY`, and calls `POST https://fcm.googleapis.com/v1/projects/${FCM_PROJECT_ID}/messages:send` per token.
     - Classifies HTTP `404` / `UNREGISTERED` / `INVALID_ARGUMENT` token errors into `invalidTokens` so caller deactivates them in `public.device_tokens`.
     - Returns `{ status: 'sent' | 'partial' | 'failed' | 'skipped', sentCount, failedCount, invalidTokens, error }`.
3. **`sms.ts`:**
   - `sendEmergencySms(phone: string | null, message: string)`:
     - If `!phone`: returns `{ status: 'skipped', providerMessageId: null, error: 'missing_phone' }`.
     - If `isSmsMockModeEnabled()`:
       - Phone ending in `'0000'` simulates a provider failure (`status: 'failed'`, `error: 'mock_sms_failure'`) for automated error-handling tests.
       - All other valid E.164 phones return `{ status: 'sent', providerMessageId: 'sms_mock_' + crypto.randomUUID().slice(0, 12), error: null }`.
     - Otherwise dispatches via configured provider (`SMS_PROVIDER`: `'twilio'` or `'msg91'`) using server-side env credentials, returning `{ status: 'sent' | 'failed', providerMessageId, error }`.
4. **`notifications.ts`:**
   - `sendUserNotification(serviceClient, params: { userId, type, title, body, data?, sendSms?: boolean, phoneOverride?: string | null, tokensOverride?: string[] })`:
     - Inserts row into `public.notifications` (`fcm_status = 'pending'`, `sms_status = sendSms ? 'pending' : 'not_applicable'`).
     - Fetches active `device_tokens` (unless `tokensOverride` supplied) and user's phone (if `sendSms` and `phoneOverride` absent).
     - Dispatches FCM via `sendFcmToTokens(...)`; deactivates any returned `invalidTokens` in `public.device_tokens` (`is_active = false`).
     - If `sendSms === true`, dispatches SMS via `sendEmergencySms(...)`.
     - Updates `public.notifications` with final `fcm_status`, `fcm_error`, `sms_status`, `sms_error`, `sms_provider_message_id`.
   - `safeSendUserNotification(...)`: wraps `sendUserNotification` in `try/catch` and logs any unexpected failure without ever throwing (used by Phases 6–8 Edge Functions so push failures never break core transactions).
   - `broadcastEmergencyBloodAlert(serviceClient, requestId: string, options?: { forceRebroadcast?: boolean; includeGeneralAppUsers?: boolean })`:
     - Loads `public.blood_requests`; if already broadcast (`broadcast_sent_at IS NOT NULL`) and `!forceRebroadcast`, returns `{ broadcasted: false, reason: 'already_broadcasted', notified_users_count: req.notified_users_count }`.
     - Calls `serviceClient.rpc('resolve_blood_request_alert_recipients', { p_request_id: requestId, p_include_general_app_users: includeGeneralAppUsers ?? true })`.
     - Dispatches both FCM push and concise emergency SMS (`"EMERGENCY BLOOD NEEDED (${blood_group}, ${units_required} unit(s)) at ${hospital_name}. Contact: ${requester_phone}. - Dhairya Foundation"`) for each recipient via `sendUserNotification(..., { sendSms: true })`.
     - Updates `public.blood_requests` (`broadcast_sent_at = now()`, `notified_users_count = recipients.length`).
     - Returns `{ broadcasted: true, notified_users_count, fcm_sent_count, sms_sent_count, failed_count }`.

### 5.2 Edge Functions (`supabase/config.toml` -> `verify_jwt = false` on all 5)

1. **`POST /functions/v1/public-blood-donor-register`:**
   - `verifyTurnstileToken(req)` + IP rate limit (`10 / 900s`, env-overridable) + Zod validate `publicBloodDonorRegisterSchema` (normalizing phone via `normalizeIndianPhone`, checking `age 18..65`, rejecting future `last_donated_on`).
   - Per-phone rate limit (`5 / 3600s`).
   - Optional auth: if valid JWT present, links `user_id = user.id`; else `user_id = null`.
   - Deduplication: if an existing `blood_donors` row already exists for `(user_id)` (when logged in) OR matching normalized `phone` with `user_id IS NULL`, updates it cleanly (`200`) or inserts new (`201`) so returning donors don't create duplicates.
   - Returns `{ donor_id, blood_group, is_available, created }`.
2. **`POST /functions/v1/public-blood-request`:**
   - `verifyTurnstileToken(req)` + IP rate limit (`5 / 900s`, env-overridable) + Zod validate `publicBloodRequestSchema` (normalizing `requester_phone`).
   - Per-phone rate limit (`3 / 3600s`).
   - Optional auth: attaches `user_id` if valid JWT present.
   - Inserts `public.blood_requests` (`status = 'open'`).
   - Determines emergency broadcast eligibility:
     - `isWithin24Hours = needed_by != null && new Date(needed_by).getTime() <= Date.now() + 24 * 60 * 60 * 1000`
     - `isEmergency = urgency === 'urgent' || urgency === 'critical' || isWithin24Hours`
     - Reads `service_settings.auto_broadcast_blood_requests` (`id = 1`).
     - If `isEmergency && settings.auto_broadcast_blood_requests`: invokes `broadcastEmergencyBloodAlert(serviceClient, inserted.id)` inside a non-failing `try/catch`.
   - Returns HTTP `201` with `{ blood_request_id, status: 'open', urgency, emergency_broadcast: <summary or { broadcasted: false, reason }> }`.
3. **`POST /functions/v1/admin-broadcast-blood-request`:**
   - `requireAuthenticatedUser(req)` + verify caller is active Admin (`auth_is_admin` / profile check -> `403 FORBIDDEN`).
   - Zod validate `adminBroadcastBloodRequestSchema` (`{ request_id, force_rebroadcast?, include_general_app_users?, reason? }`).
   - Verify target `blood_requests` exists (`404 NOT_FOUND`) and `status IN ('open', 'in_progress')` (`409 INVALID_STATE_TRANSITION`).
   - If `broadcast_sent_at IS NOT NULL` and `!force_rebroadcast`, return `409 CONFLICT` ("Broadcast already sent for this request. Set force_rebroadcast=true with a reason to resend.").
   - If `force_rebroadcast === true` and no `reason` (`< 3` chars), return `400 VALIDATION_ERROR`.
   - Executes `broadcastEmergencyBloodAlert(...)` and writes an immutable `audit_logs` record (`action = 'blood_request.broadcast_triggered'`, `entity_type = 'blood_request'`, `entity_id = request_id`).
   - Returns HTTP `200` with broadcast summary.
4. **`POST /functions/v1/public-contact-enquiry`:**
   - `verifyTurnstileToken(req)` + IP rate limit (`5 / 900s`, env-overridable) + Zod validate `publicContactEnquirySchema` (enforcing at least one of `phone` or `email`).
   - Inserts `public.contact_enquiries` (`status = 'open'`).
   - Returns HTTP `201` with `{ enquiry_id, status: 'open', created_at }`.
5. **`POST /functions/v1/dispatch-notification` (Internal Only):**
   - Strictly authenticates internal caller by constant-time verifying `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` (never accepts `anon` or regular user JWTs -> `401 AUTH_REQUIRED` / `403 FORBIDDEN`).
   - Zod validates `dispatchNotificationSchema` (`{ user_id, type, title, body, data?, send_sms? }`) and invokes `sendUserNotification(serviceClient, ...)`.
   - Returns HTTP `200` with `{ notification_id, fcm_status, sms_status }`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/blood-notifications.ts` and re-export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `publicBloodDonorRegisterSchema`
- `publicBloodRequestSchema`
- `adminBroadcastBloodRequestSchema`
- `adminSearchBloodDonorsSchema`
- `adminUpdateBloodDonorSchema`
- `adminUpdateBloodRequestSchema`
- `publicContactEnquirySchema` (`.superRefine()` requiring `phone` or `email`)
- `adminUpdateContactEnquirySchema`
- `registerDeviceTokenSchema`
- `deactivateDeviceTokenSchema`
- `markNotificationsReadSchema`
- `dispatchNotificationSchema`
- Export all inferred TypeScript types.

---

## 7. Security, Broadcast & Failure-Isolation Verification Matrix

| Scenario                                                                                                                                 | Expected Behavior                                                                                                                                                                                                                                                                                                                                                                                        |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public visitor registers blood donor via `public-blood-donor-register`                                                                   | `201`; age `< 18` or `> 65` or future `last_donated_on` rejected `400 VALIDATION_ERROR`; repeat registration with same phone updates cleanly without duplicate row                                                                                                                                                                                                                                       |
| Public visitor submits `public-contact-enquiry` with neither `phone` nor `email`                                                         | `400 VALIDATION_ERROR`; valid submission returns `201`                                                                                                                                                                                                                                                                                                                                                   |
| Emergency blood request (`urgency: 'critical'` OR `urgency: 'normal'` with `needed_by` in 12 hours) submitted via `public-blood-request` | Automatically resolves eligible recipients and sends BOTH FCM push (`fcm_status = 'sent'`) AND SMS (`sms_status = 'sent'`), stamps `broadcast_sent_at` and `notified_users_count`                                                                                                                                                                                                                        |
| Recipient filtering accuracy on emergency blood request for `O+`                                                                         | Alerts (a) opted-in active `O+` donor with `is_available = true` and >90 days since last donation AND (b) opted-in active mobile app user with NO donor profile; EXCLUDES: (c) `A+` donor, (d) `O+` donor who donated 30 days ago (within 90-day cooldown), (e) `O+` donor with `is_available = false`, (f) user with `blood_alert_opt_in = false`, (g) suspended user, and (h) the requester themselves |
| Non-emergency blood request (`urgency: 'normal'` and `needed_by` > 24h or null) OR `auto_broadcast_blood_requests = false`               | Request saved (`201`) with `emergency_broadcast.broadcasted = false` and zero notifications sent until admin triggers `admin-broadcast-blood-request`                                                                                                                                                                                                                                                    |
| `admin-broadcast-blood-request` called by non-admin                                                                                      | `403 FORBIDDEN`                                                                                                                                                                                                                                                                                                                                                                                          |
| `admin-broadcast-blood-request` called twice without `force_rebroadcast`                                                                 | First succeeds (`200`) + writes `audit_logs`; second blocked (`409 CONFLICT`); calling with `force_rebroadcast: true` + `reason` succeeds + writes `audit_logs`                                                                                                                                                                                                                                          |
| Device token registered (`register_device_token`), re-registered on login by `userB`, and deactivated (`deactivate_device_token`)        | Re-assigns token cleanly on account switch without unique error; `deactivate_device_token` sets `is_active = false`; unregistered mock token (`invalid_mock_*`) is automatically deactivated during push dispatch                                                                                                                                                                                        |
| FCM or SMS failure occurs during ride status update or emergency blood request (`fail_mock_*` / phone ending `0000`)                     | Core request STILL succeeds (`200`/`201`); `notifications` records `fcm_status = 'failed'` / `sms_status = 'failed'` with diagnostic error                                                                                                                                                                                                                                                               |
| Regular authenticated user or `anon` calls `POST /functions/v1/dispatch-notification`                                                    | `403 FORBIDDEN` / `401 AUTH_REQUIRED`; calling with `service_role` Bearer token succeeds (`200`)                                                                                                                                                                                                                                                                                                         |
| `admin_search_blood_donors` filters by `blood_group`, `city_area`, `only_eligible_cooldown = true`                                       | Returns strictly matching paginated donors; non-admin denied `403 FORBIDDEN`                                                                                                                                                                                                                                                                                                                             |
| `admin_update_blood_request`, `admin_update_blood_donor`, `admin_update_contact_enquiry`                                                 | Enforce active admin role, terminal status guards, idempotency, and write immutable `audit_logs`                                                                                                                                                                                                                                                                                                         |
| `FCM_MOCK_MODE=true` or `SMS_MOCK_MODE=true` when `APP_ENV=production` or `staging`                                                      | Both `isFcmMockModeEnabled()` and `isSmsMockModeEnabled()` return `false`                                                                                                                                                                                                                                                                                                                                |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–9 migrations cleanly with zero SQL errors and 100% RLS enabled.
2. `pnpm db:types` regenerates `packages/shared/src/types/database.types.ts` including all Phase 9 RPC signatures.
3. `@workspace/shared` exports `blood-notifications.ts` schemas/types and passes typecheck + unit tests.
4. `deno check` passes on all `_shared/*.ts`, all 5 new Phase 9 Edge Functions, and all updated Phase 6–8 Edge Functions.
5. Deno unit tests pass for `_shared/fcm.ts`, `_shared/sms.ts`, and `_shared/notifications.ts`.
6. Integration test suite (`supabase/tests/integration/blood_and_notifications.test.ts`) verifies every scenario in Section 7 against live local Supabase + served Edge Functions, and all prior Phase 1–8 integration tests remain green with non-blocking notifications wired.
7. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
