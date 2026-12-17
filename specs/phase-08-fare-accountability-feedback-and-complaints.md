# Phase 8 Specification — Fare Accountability, Feedback & Complaints

> **Historical baseline · Phase 08.** Retain explicit fare approval, complaints, ratings and disputes in 16 and 18–19. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 08 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b, Phase 4, Phase 5, Phase 6, Phase 7 Complete; `docs/architecture.md` (§5.3), `docs/database-design.md` (§3.5, §3.6, §4.2), `docs/api-contracts.md` (§5 Phase 8), `docs/decisions/006`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the complete backend fare accountability, dispute resolution, ride rating, and complaint management subsystem:

1. **Mid-Ride / Pre-Ride Fare Change Approval Flow (`request-fare-change` & `respond-fare-change`):** Assigned riders can propose a fare revision with a mandatory reason; passengers explicitly approve or reject it. Approval atomically updates `bookings.agreed_fare_paise` and recalculates `bookings.commission_amount_paise` using the snapshotted basis points, while pending requests automatically expire if the ride completes or cancels.
2. **User Final Fare Confirmation & Mismatch Detection (`submit_user_fare_confirmation`):** Passengers confirm the actual final amount paid on completed rides. Any mismatch against `rider_reported_fare_paise` or `agreed_fare_paise` automatically sets `fare_mismatch = true` and `fare_dispute_status = 'flagged'` for admin review.
3. **Ride Feedback & Complaints (`submit_ride_feedback`, `submit_complaint`):** Passengers submit a 1–5 rating per completed booking and file categorized complaints (linked optionally to a booking, automatically resolving `against_rider_id` server-side).
4. **Audited Admin Dispute & Complaint Resolution (`admin_resolve_fare_dispute`, `admin_update_complaint`):** Active admins move flagged fare disputes and complaints through review and resolution with mandatory resolution notes and immutable `audit_logs`.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–7 migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **Accounting Integrity Rule (ADR-006):** Fare changes MUST be rejected once an online ride payment has already been captured (`payment_method = 'online' AND ride_payment_status = 'captured'`). Fare changes never alter historical completed bookings.
4. **Canonical Error Codes Only:** Use strictly the 22 canonical error codes in `@workspace/shared` and `supabase/functions/_shared/error-codes.ts`.
5. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.

---

## 3. Scope

### 3.1 In Scope

1. **Fare Accountability RPCs & Terminal Expiry Trigger (Forward Migration 1):**
   - `AFTER UPDATE OF status ON public.bookings` trigger `expire_pending_fare_change_on_terminal_booking()` automatically marking any still-`pending` `fare_change_requests` as `'expired'` when a booking reaches `completed`, `cancelled_*`, or `expired`.
   - `public.request_fare_change(p_booking_id, p_proposed_fare_paise, p_reason)`
   - `public.respond_fare_change(p_request_id, p_decision)`
   - `public.submit_user_fare_confirmation(p_booking_id, p_confirmed_fare_paise)`
2. **Feedback, Complaints & Audited Admin Resolution RPCs (Forward Migration 2):**
   - `public.submit_ride_feedback(p_booking_id, p_rating, p_comment)`
   - `public.submit_complaint(p_booking_id, p_category, p_description)`
   - `public.admin_resolve_fare_dispute(p_booking_id, p_status, p_notes)`
   - `public.admin_update_complaint(p_complaint_id, p_status, p_resolution_notes)`
3. **Two Supabase Edge Functions:**
   - `POST /functions/v1/request-fare-change` (Auth + `Idempotency-Key`)
   - `POST /functions/v1/respond-fare-change` (Auth)
4. **`@workspace/shared` Fare, Feedback & Complaint Contracts:**
   - `packages/shared/src/schemas/fare-feedback.ts` exporting all Phase 8 Zod schemas and inferred TypeScript types.
5. **Automated Unit & Integration Tests:**
   - Shared schema unit tests (`fare-feedback-schemas.test.ts`).
   - Comprehensive live integration test suite (`supabase/tests/integration/fare_feedback_and_complaints.test.ts`).

### 3.2 Explicit Out of Scope

- Live FCM push alerts to the passenger when a fare change is requested or to the rider when approved/rejected (**Phase 9**; Phase 8 Edge Functions emit structured logs ready for Phase 9 notification wiring).
- Paginated admin dashboard analytics and dispute/complaint list endpoints (**Phase 10**).
- Automated financial refunds or retroactive adjustments to already-captured Razorpay online payments.

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;`, revoke `EXECUTE` from `PUBLIC` and `anon`, and raise deterministic `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 `expire_pending_fare_change_on_terminal_booking()` & `expire_pending_fare_change_on_ride_payment()` Triggers

- Attached `AFTER UPDATE OF status, ride_payment_status, assigned_rider_id ON public.bookings FOR EACH ROW` when:
  - `NEW.status IN ('completed', 'cancelled_by_user', 'cancelled_by_rider', 'cancelled_by_admin', 'expired') AND OLD.status IS DISTINCT FROM NEW.status`, OR
  - `NEW.payment_method = 'online' AND NEW.ride_payment_status IN ('created', 'authorized', 'captured') AND OLD.ride_payment_status IS DISTINCT FROM NEW.ride_payment_status`, OR
  - `OLD.assigned_rider_id IS DISTINCT FROM NEW.assigned_rider_id`.
- Attached `AFTER INSERT OR UPDATE OF status ON public.ride_payments FOR EACH ROW WHEN (NEW.status IN ('created', 'authorized', 'captured'))`.
- Both mark any `public.fare_change_requests` row for the booking with `status = 'pending'` as `status = 'expired'`, `responded_at = now()`.

### 4.2 `public.request_fare_change(p_booking_id uuid, p_proposed_fare_paise integer, p_reason text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Resolve `v_caller_rider_id := public.auth_current_rider_id()`; if null raise `[RIDER_NOT_APPROVED]`.
  - Validate `p_booking_id IS NOT NULL`, `p_proposed_fare_paise IS NOT NULL AND p_proposed_fare_paise >= 0`, and `length(trim(COALESCE(p_reason, ''))) >= 3` (`[VALIDATION_ERROR]`).
  - Lock `public.bookings` (`p_booking_id`) `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - Verify `booking.assigned_rider_id = v_caller_rider_id` (`[FORBIDDEN] Only the assigned rider can request a fare change.`).
  - Verify `booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress')` (`[INVALID_STATE_TRANSITION] Fare changes can only be requested during an active ride.`).
  - Verify NOT (`booking.payment_method = 'online'` AND (`booking.ride_payment_status IN ('created', 'authorized', 'captured')` OR open/captured `ride_payments` exist)) (`[INVALID_STATE_TRANSITION] Cannot change fare once online payment has been initiated or captured.`).
  - Verify `NOT (booking.payment_method = 'online' AND p_proposed_fare_paise = 0)` (`[VALIDATION_ERROR] Proposed fare must be greater than zero for online payment bookings.`).
  - Verify `p_proposed_fare_paise IS DISTINCT FROM booking.agreed_fare_paise` (`[VALIDATION_ERROR] Proposed fare must differ from the current agreed fare.`).
  - Check for existing `pending` row in `public.fare_change_requests` for `p_booking_id` (and map `23505` on `idx_fare_change_one_pending_per_booking`) -> `[CONFLICT] A pending fare change request already exists for this booking.`.
- **Behavior:**
  - Inserts `public.fare_change_requests` (`booking_id`, `requested_by_rider_id = v_caller_rider_id`, `previous_fare_paise = booking.agreed_fare_paise`, `proposed_fare_paise = p_proposed_fare_paise`, `reason = trim(p_reason)`, `status = 'pending'`).
  - Inserts `public.booking_events` (`event_type = 'fare_change_requested'`, `actor_id = auth.uid()`, `actor_role = 'rider'`, `metadata = { request_id, previous_fare_paise, proposed_fare_paise, reason }`).
  - Returns JSONB `{ "fare_change_request": <row>, "booking_user_id": booking.user_id }`.

### 4.3 `public.respond_fare_change(p_request_id uuid, p_decision public.fare_change_status)`

- **Grants:** `authenticated`, `service_role`.
- **Deterministic Lock Ordering:**
  1. `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  2. Validate `p_request_id IS NOT NULL` and `p_decision IN ('approved', 'rejected')` (`[VALIDATION_ERROR]`).
  3. Lookup `booking_id` from `public.fare_change_requests WHERE id = p_request_id` (`[NOT_FOUND]` if absent).
  4. **Acquire locks in strict global order:**
     - `SELECT * FROM public.bookings WHERE id = v_booking_id FOR UPDATE`
     - `SELECT * FROM public.fare_change_requests WHERE id = p_request_id FOR UPDATE`
  5. Verify `booking.user_id = auth.uid()` (`[FORBIDDEN] Only the booking user can respond to fare change requests.`).
  6. Verify `req.status = 'pending'` (`[INVALID_STATE_TRANSITION]` if already `approved`, `rejected`, or `expired`).
  7. Verify `booking.status IN ('accepted', 'arrived_at_pickup', 'in_progress')`, `booking.assigned_rider_id = req.requested_by_rider_id`, and NOT (`booking.payment_method = 'online'` AND (`booking.ride_payment_status IN ('created', 'authorized', 'captured')` OR open/captured `ride_payments` exist)) (`[INVALID_STATE_TRANSITION]`). Also reject `0`-paise approval on `online` bookings (`[VALIDATION_ERROR]`).
- **Behavior:**
  - Update `public.fare_change_requests`: `status = p_decision`, `responded_by_user_id = auth.uid()`, `responded_at = now()`.
  - If `p_decision = 'approved'`:
    - Recompute `v_new_commission := round((req.proposed_fare_paise::numeric * booking.commission_rate_bps_snapshot) / 10000.0)::integer`.
    - Update `public.bookings`: `agreed_fare_paise = req.proposed_fare_paise`, `commission_amount_paise = v_new_commission`.
    - Insert `public.booking_events` (`event_type = 'fare_change_approved'`, `actor_id = auth.uid()`, `actor_role = 'user'`, `metadata = { request_id, previous_fare_paise, agreed_fare_paise: req.proposed_fare_paise, commission_amount_paise: v_new_commission }`).
  - Else (`p_decision = 'rejected'`):
    - Leave `bookings.agreed_fare_paise` unchanged.
    - Insert `public.booking_events` (`event_type = 'fare_change_rejected'`, `actor_id = auth.uid()`, `actor_role = 'user'`, `metadata = { request_id, proposed_fare_paise: req.proposed_fare_paise }`).
  - Return JSONB `{ "fare_change_request": <updated row>, "booking": <updated booking row>, "rider_user_id": <assigned rider's user_id> }`.

### 4.4 `public.submit_user_fare_confirmation(p_booking_id uuid, p_confirmed_fare_paise integer)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Validate `p_booking_id IS NOT NULL` and `p_confirmed_fare_paise IS NOT NULL AND p_confirmed_fare_paise >= 0` (`[VALIDATION_ERROR]`).
  - Lock `public.bookings` (`p_booking_id`) `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - Verify `booking.user_id = auth.uid()` (`[FORBIDDEN]`).
  - Verify `booking.status = 'completed'` (`[INVALID_STATE_TRANSITION] Final fare can only be confirmed for a completed ride.`).
  - Idempotency / immutability:
    - If `booking.user_confirmed_fare_paise = p_confirmed_fare_paise`, return `{ "booking": <row>, "already_confirmed": true, "fare_mismatch": booking.fare_mismatch }`.
    - If `booking.user_confirmed_fare_paise IS NOT NULL`, raise `[CONFLICT] Final fare has already been confirmed with a different amount.`.
- **Mismatch Detection & Commit:**
  - `v_new_mismatch := (booking.rider_reported_fare_paise IS NOT NULL AND p_confirmed_fare_paise <> booking.rider_reported_fare_paise) OR (booking.agreed_fare_paise IS NOT NULL AND p_confirmed_fare_paise <> booking.agreed_fare_paise)`.
  - `v_final_mismatch := booking.fare_mismatch OR v_new_mismatch`.
  - `v_next_dispute_status := CASE WHEN v_final_mismatch AND booking.fare_dispute_status = 'none' THEN 'flagged'::public.fare_dispute_status ELSE booking.fare_dispute_status END`.
  - Update `public.bookings`: `user_confirmed_fare_paise = p_confirmed_fare_paise`, `fare_mismatch = v_final_mismatch`, `fare_dispute_status = v_next_dispute_status`.
  - Insert `public.booking_events` (`event_type = 'user_fare_confirmed'`, `actor_id = auth.uid()`, `actor_role = 'user'`, `metadata = { user_confirmed_fare_paise: p_confirmed_fare_paise, rider_reported_fare_paise: booking.rider_reported_fare_paise, agreed_fare_paise: booking.agreed_fare_paise, fare_mismatch: v_final_mismatch }`).
  - If `v_new_mismatch AND NOT booking.fare_mismatch`, also insert `public.booking_events` (`event_type = 'fare_mismatch_flagged'`, `actor_role = 'system'`, `metadata = { agreed_fare_paise, rider_reported_fare_paise, user_confirmed_fare_paise }`).
  - Return `{ "booking": <updated row>, "already_confirmed": false, "fare_mismatch": v_final_mismatch }`.

### 4.5 `public.submit_ride_feedback(p_booking_id uuid, p_rating smallint, p_comment text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]`, `[ACCOUNT_SUSPENDED]`.
  - Validate `p_booking_id IS NOT NULL`, `p_rating BETWEEN 1 AND 5`, and optional trimmed comment `<= 1000` chars (`[VALIDATION_ERROR]`).
  - Fetch `public.bookings` (`[NOT_FOUND]` if absent).
  - Verify `booking.user_id = auth.uid()` (`[FORBIDDEN]`), `booking.status = 'completed'` (`[INVALID_STATE_TRANSITION]`), and `booking.assigned_rider_id IS NOT NULL` (`[INVALID_STATE_TRANSITION]`).
- **Behavior:**
  - Inserts into `public.ride_feedback (booking_id, user_id, rider_id, rating, comment)` deriving `user_id = auth.uid()` and `rider_id = booking.assigned_rider_id` server-side.
  - Maps duplicate `booking_id` (`23505`) to `[CONFLICT] Feedback has already been submitted for this booking.`.
  - Returns inserted `ride_feedback` row as JSONB.

### 4.6 `public.submit_complaint(p_booking_id uuid DEFAULT NULL, p_category text DEFAULT NULL, p_description text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]`, `[ACCOUNT_SUSPENDED]`.
  - Validate `p_category IN ('overcharging', 'rider_behavior', 'delay', 'safety', 'vehicle_condition', 'other')` and `length(trim(COALESCE(p_description, ''))) BETWEEN 10 AND 2000` (`[VALIDATION_ERROR]`).
  - If `p_booking_id IS NOT NULL`:
    - Fetch `public.bookings` (`[NOT_FOUND]` if absent).
    - Verify caller is `booking.user_id` OR `booking.assigned_rider_id = public.auth_current_rider_id()` (`[FORBIDDEN] You can only attach complaints to your own bookings.`).
    - Set `v_against_rider_id := CASE WHEN booking.user_id = auth.uid() THEN booking.assigned_rider_id ELSE NULL END`.
- **Behavior:**
  - Inserts `public.complaints` (`booking_id`, `reporter_user_id = auth.uid()`, `against_rider_id = v_against_rider_id`, `category`, `description = trim(p_description)`, `status = 'open'`).
  - Returns inserted `complaints` row as JSONB.

### 4.7 `public.admin_resolve_fare_dispute(p_booking_id uuid, p_status public.fare_dispute_status, p_notes text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - Validate `p_booking_id IS NOT NULL`, `p_status IN ('under_review', 'resolved')`, and `length(trim(COALESCE(p_notes, ''))) >= 3` (`[VALIDATION_ERROR]`).
  - Lock `public.bookings` (`p_booking_id`) `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - Verify `booking.fare_mismatch = true OR booking.fare_dispute_status <> 'none'` (`[INVALID_STATE_TRANSITION] Booking has no flagged fare discrepancy.`).
  - If `booking.fare_dispute_status = p_status AND COALESCE(booking.fare_dispute_notes, '') = trim(p_notes)`:
    - Idempotent return `{ "booking": <row>, "updated": false }` (no duplicate `audit_logs`).
  - If `booking.fare_dispute_status = 'resolved'`:
    - Raise `[INVALID_STATE_TRANSITION] Resolved fare disputes cannot be modified or reopened.`.
- **Behavior:**
  - Update `public.bookings`: `fare_dispute_status = p_status`, `fare_dispute_notes = trim(p_notes)`, `fare_dispute_resolved_by = CASE WHEN p_status = 'resolved' THEN v_actor_id ELSE booking.fare_dispute_resolved_by END`, `fare_dispute_resolved_at = CASE WHEN p_status = 'resolved' THEN now() ELSE booking.fare_dispute_resolved_at END`.
  - Insert `public.booking_events` (`event_type = 'fare_dispute_updated'`, `actor_id = v_actor_id`, `actor_role = 'admin'`, `metadata = { from_dispute_status, to_dispute_status: p_status, notes: trim(p_notes) }`).
  - Call `public.write_audit_log(...)` (`action = 'booking.fare_dispute_updated'`, `entity_type = 'booking'`, `entity_id = p_booking_id`, before/after state, reason = `trim(p_notes)`).
  - Return `{ "booking": <updated row>, "updated": true }`.

### 4.8 `public.admin_update_complaint(p_complaint_id uuid, p_status public.complaint_status, p_resolution_notes text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - Validate `p_complaint_id IS NOT NULL` and `p_status IN ('in_review', 'resolved', 'dismissed')` (`[VALIDATION_ERROR]`).
  - If `p_status IN ('resolved', 'dismissed')` and `length(trim(COALESCE(p_resolution_notes, ''))) < 3` -> `[VALIDATION_ERROR] Resolution notes are required when resolving or dismissing a complaint.`.
  - Lock `public.complaints` (`p_complaint_id`) `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - If `complaint.status = p_status AND COALESCE(complaint.resolution_notes, '') = COALESCE(NULLIF(trim(p_resolution_notes), ''), complaint.resolution_notes, '')`:
    - Idempotent return `{ "complaint": <row>, "updated": false }` (no duplicate `audit_logs`).
  - If `complaint.status IN ('resolved', 'dismissed')`:
    - Raise `[INVALID_STATE_TRANSITION] Closed complaints cannot transition to another status.`.
- **Behavior:**
  - Update `public.complaints`: `status = p_status`, `resolution_notes = COALESCE(NULLIF(trim(p_resolution_notes), ''), complaint.resolution_notes)`, `resolved_by = CASE WHEN p_status IN ('resolved', 'dismissed') THEN v_actor_id ELSE complaint.resolved_by END`, `resolved_at = CASE WHEN p_status IN ('resolved', 'dismissed') THEN now() ELSE complaint.resolved_at END`.
  - Call `public.write_audit_log(...)` (`action = 'complaint.status_updated'`, `entity_type = 'complaint'`, `entity_id = p_complaint_id`, before/after state, reason = `NULLIF(trim(p_resolution_notes), '')`).
  - Return `{ "complaint": <updated row>, "updated": true }`.

---

## 5. Edge Function Contracts

Configure `verify_jwt = false` in `supabase/config.toml` for both Edge Functions below and enforce JWT inside each handler via `requireAuthenticatedUser(req)` for canonical `401 AUTH_REQUIRED` envelopes.

### 5.1 `POST /functions/v1/request-fare-change`

- Pipeline:
  1. `createEdgeHandler({ methods: ['POST'] })`
  2. `requireAuthenticatedUser(req)` + `requireIdempotencyKey(req)` + Zod validate `requestFareChangeSchema`.
  3. Wrap in `withIdempotency(serviceClient, { actorId: user.id, scope: 'request_fare_change', key, payload })`.
  4. Invoke `userClient.rpc('request_fare_change', { p_booking_id, p_proposed_fare_paise, p_reason })`.
  5. Log structured event (`fare.change_requested`) ready for Phase 9 FCM push to `booking_user_id`.
  6. Return HTTP `201` via `jsonSuccess`.

### 5.2 `POST /functions/v1/respond-fare-change`

- Pipeline:
  1. `createEdgeHandler({ methods: ['POST'] })`
  2. `requireAuthenticatedUser(req)` + Zod validate `respondFareChangeSchema`.
  3. Invoke `userClient.rpc('respond_fare_change', { p_request_id, p_decision })`.
  4. Log structured event (`fare.change_responded`) ready for Phase 9 FCM push to `rider_user_id`.
  5. Return HTTP `200` via `jsonSuccess`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/fare-feedback.ts` and re-export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `requestFareChangeSchema` (`booking_id`, `proposed_fare_paise`, `reason` 3..500 chars)
- `respondFareChangeSchema` (`request_id`, `decision: z.enum(['approved', 'rejected'])`)
- `submitUserFareConfirmationSchema` (`booking_id`, `confirmed_fare_paise`)
- `submitRideFeedbackSchema` (`booking_id`, `rating` int 1..5, `comment` optional max 1000 chars)
- `submitComplaintSchema` (`booking_id` optional, `category: z.enum(COMPLAINT_CATEGORIES)`, `description` 10..2000 chars)
- `adminResolveFareDisputeSchema` (`booking_id`, `status: z.enum(['under_review', 'resolved'])`, `notes` 3..1000 chars)
- `adminUpdateComplaintSchema` (`complaint_id`, `status: z.enum(['in_review', 'resolved', 'dismissed'])`, `resolution_notes` optional/required on close via `.superRefine()`)
- Export all inferred TypeScript types.

---

## 7. Security, Accounting & Edge-Case Verification Matrix

| Scenario                                                                                       | Expected Behavior                                                                                                                                                                                      |
| :--------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Non-assigned rider or passenger calls `POST /functions/v1/request-fare-change`                 | `403 FORBIDDEN`                                                                                                                                                                                        |
| Assigned rider requests fare change with identical `Idempotency-Key` twice                     | Exact cached `201` replayed; different payload returns `409 IDEMPOTENCY_CONFLICT`                                                                                                                      |
| Assigned rider requests second fare change while one is still `pending`                        | `409 CONFLICT`                                                                                                                                                                                         |
| Assigned rider requests fare change equal to current `agreed_fare_paise`                       | `400 VALIDATION_ERROR`                                                                                                                                                                                 |
| Assigned rider requests fare change on an `online` booking whose payment is already `captured` | `409 INVALID_STATE_TRANSITION`                                                                                                                                                                         |
| Passenger rejects fare change via `POST /functions/v1/respond-fare-change`                     | Request marked `rejected`; `agreed_fare_paise` unchanged; rider can submit a new request afterward                                                                                                     |
| Passenger approves fare change (e.g., ₹100 -> ₹150 at 2% commission)                           | Request marked `approved`; `agreed_fare_paise = 15000`, `commission_amount_paise = 300`; on cash completion, rider accrues `300` paise commission                                                      |
| Ride completes or cancels while a fare change request is still `pending`                       | Trigger automatically marks the pending request `expired`; late user response fails with `409 INVALID_STATE_TRANSITION`                                                                                |
| Passenger confirms final fare matching `agreed_fare_paise` and `rider_reported_fare_paise`     | `fare_mismatch = false`, `fare_dispute_status = 'none'`; identical repeat call returns `already_confirmed: true`; different amount fails with `409 CONFLICT`                                           |
| Passenger confirms ₹180 when rider reported ₹150 (or agreed was ₹150)                          | `fare_mismatch = true`, `fare_dispute_status = 'flagged'`, `fare_mismatch_flagged` event recorded                                                                                                      |
| Passenger submits feedback (`rating: 5`) on a `completed` ride                                 | Succeeds with `rider_id` derived server-side; second submission fails `409 CONFLICT`; feedback on non-completed ride fails `409 INVALID_STATE_TRANSITION`; unrelated `userB` fails `403 FORBIDDEN`     |
| User submits general complaint (no booking) and booking-linked complaint                       | Both succeed; booking-linked complaint auto-populates `against_rider_id`; attaching another user's `booking_id` fails `403 FORBIDDEN`                                                                  |
| Non-admin calls `admin_resolve_fare_dispute` or `admin_update_complaint`                       | `403 FORBIDDEN`                                                                                                                                                                                        |
| Admin reviews (`under_review`) then resolves (`resolved`) a flagged fare dispute               | Succeeds, sets `fare_dispute_resolved_by`/`at`, writes `audit_logs`; repeat identical call is idempotent (`updated: false`); reopening `resolved -> under_review` fails `409 INVALID_STATE_TRANSITION` |
| Admin moves complaint `open -> in_review -> resolved` (requiring notes on close)               | Succeeds, sets `resolved_by`/`at`, writes `audit_logs`; missing notes on `resolved`/`dismissed` fails `400 VALIDATION_ERROR`; mutating a closed complaint fails `409 INVALID_STATE_TRANSITION`         |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–8 migrations cleanly with zero SQL errors and 100% RLS enabled.
2. `pnpm db:types` regenerates `packages/shared/src/types/database.types.ts` including all Phase 8 RPC signatures.
3. `@workspace/shared` exports `fare-feedback.ts` schemas/types and passes typecheck + unit tests.
4. `deno check` passes on `supabase/functions/request-fare-change/index.ts` and `supabase/functions/respond-fare-change/index.ts`.
5. Integration test suite (`supabase/tests/integration/fare_feedback_and_complaints.test.ts`) verifies every scenario in Section 7 against live local Supabase + served Edge Functions.
6. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
