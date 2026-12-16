# Phase 6 Specification — Per-KM Fare Estimation, Ambulance Booking & Atomic Dispatch

> **Historical baseline · Phase 06.** Supersede automatic assignment and waves with city invitations, comparison and selection in 15–17. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 06 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** Phase 1, Phase 2, Phase 3, Phase 3b, Phase 4, Phase 5 Complete; `docs/architecture.md` (§5.2, §5.3), `docs/database-design.md` (§3.5, §3.8, §4.2), `docs/api-contracts.md` (§5 Phase 6), `docs/decisions/003`, `docs/decisions/006`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Implement the core single-city ambulance booking, admin-configured per-kilometer fare estimation, and atomic nearest-rider dispatch engine using strictly PostgreSQL, PostGIS, `pg_cron`, and Supabase Edge Functions (zero Redis or external message queues):

1. **Server-Side Per-KM Fare Estimation (`estimate_ambulance_fare`):** Calculates PostGIS spherical distance × `road_distance_multiplier` and applies `service_settings` pricing (`per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`) so admin rate changes take effect immediately for all new quotes and bookings.
2. **Idempotent Booking Creation & PostGIS Nearest-Rider Matching (`create-booking` + `create_booking_and_dispatch_wave`):** Validates city service bounds, enforces max one active booking per user, snapshots pricing and commission rates onto the booking, finds nearest eligible riders via PostGIS + `public.is_rider_dispatch_eligible()`, creates time-bounded Wave 1 offers, and falls back to `no_rider_available` with the NGO emergency helpline when no riders are available.
3. **Atomic First-Accept-Wins (`respond-booking-offer` + `accept_booking_offer`):** Serializes concurrent rider acceptances using deterministic `FOR UPDATE` row locking so two riders can **never** simultaneously win the same booking, atomically superseding competing offers.
4. **Offer Rejection, Expiration & Wave Escalation (`reject_booking_offer`, `dispatch_next_booking_wave`, `process_expired_booking_offers` + `pg_cron`):** Automatically escalates to previously unoffered eligible riders across expanding radii (`initial_matching_radius_meters` → `max_matching_radius_meters`) up to `max_offer_waves`, then transitions cleanly to `no_rider_available`.
5. **Role-Enforced Cancellations & Audited Admin Manual Dispatch / Reassignment (`cancel-booking`, `admin-assign-rider`):** Guarantees human operational override and full auditability in `booking_events` and `audit_logs`.

---

## 2. Hard Boundaries & Preservation Rules

1. **Zero-Touch Frontend Rule:** Do **NOT** create, modify, rename, or delete any files inside `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`.
2. **Forward-Only Migrations:** Never modify existing Phase 1–5 migration files. Add new timestamped migration(s) in `supabase/migrations/`.
3. **No Forbidden Infrastructure:** Do NOT introduce Redis, Kafka, BullMQ, RabbitMQ, or background worker servers. Use PostgreSQL `FOR UPDATE`, `expires_at` checks, and `pg_cron`.
4. **Canonical Error Codes Only:** Use strictly the 22 canonical error codes in `@workspace/shared` and `supabase/functions/_shared/error-codes.ts`.
5. **Generated DB Types Only:** Regenerate `packages/shared/src/types/database.types.ts` via `pnpm db:types` after migrations.

---

## 3. Scope

### 3.1 In Scope

1. **Pricing & Matching RPCs (Forward Migration 1):**
   - `public.is_point_in_service_area(p_lat double precision, p_lng double precision) RETURNS boolean` (internal helper using `service_settings.service_polygon` or `ST_DWithin(..., service_center, service_radius_meters)`).
   - `public.estimate_ambulance_fare(p_pickup_lat, p_pickup_lng, p_destination_lat, p_destination_lng)`
   - `public.dispatch_next_booking_wave(p_booking_id uuid)` (internal wave-escalation helper)
   - `public.create_booking_and_dispatch_wave(...)`
2. **Atomic Offer Response, Expiration & `pg_cron` (Forward Migration 2):**
   - `public.accept_booking_offer(p_offer_id uuid)`
   - `public.reject_booking_offer(p_offer_id uuid, p_reason text DEFAULT NULL)`
   - `public.process_expired_booking_offers()` (`service_role` only, callable deterministically in tests and scheduled via `pg_cron`)
3. **Cancellation & Admin Manual Dispatch / Reassignment RPCs (Forward Migration 3):**
   - `public.cancel_booking(p_booking_id uuid, p_reason text DEFAULT NULL)`
   - `public.admin_assign_or_reassign_rider(p_booking_id uuid, p_rider_id uuid, p_reason text)`
4. **Four Supabase Edge Functions:**
   - `POST /functions/v1/create-booking` (Auth + `Idempotency-Key`)
   - `POST /functions/v1/respond-booking-offer` (Auth)
   - `POST /functions/v1/cancel-booking` (Auth)
   - `POST /functions/v1/admin-assign-rider` (Auth)
5. **`@workspace/shared` Booking & Dispatch Schemas:**
   - `packages/shared/src/schemas/booking.ts` exporting all request/response Zod schemas and inferred TypeScript types.
6. **Automated Unit & Concurrency Integration Tests:**
   - Shared booking schema unit tests (`booking-schemas.test.ts`).
   - Comprehensive live integration & concurrency test suite (`supabase/tests/integration/booking_and_dispatch.test.ts`).

### 3.2 Explicit Out of Scope

- Mobile rider GPS ping RPC (`upsert_rider_location`) and ride lifecycle transitions (`arrived_at_pickup`, `in_progress`, `completed`) + cash-ride commission posting (**Phase 7**; Phase 6 tests seed `rider_locations` via `service_role` and may transition a booking to `in_progress` via `service_role` to test cancellation guardrails).
- Fare change requests, user fare confirmation, feedback, and complaints (**Phase 8**).
- Live FCM push delivery to offered riders / passengers (**Phase 9**; Phase 6 Edge Functions return the matched `offered_rider_user_ids` / log structured notification events so Phase 9 plugs FCM dispatch in cleanly without changing RPC contracts).

---

## 4. Detailed Database & RPC Contracts

All `SECURITY DEFINER` RPCs MUST declare `SET search_path = public, extensions, pg_temp;`, revoke `EXECUTE` from `PUBLIC` and `anon`, and raise deterministic `[<ERROR_CODE>] <message>` exceptions with `ERRCODE = 'P0001'`.

### 4.1 `public.is_point_in_service_area(p_lat double precision, p_lng double precision)`

- `STABLE SECURITY DEFINER`, internal helper (`authenticated`, `service_role`).
- Validates `p_lat BETWEEN -90 AND 90` and `p_lng BETWEEN -180 AND 180`.
- Reads `service_settings` (`id = 1`) and returns:
  - If `service_polygon IS NOT NULL`: `extensions.ST_Covers(service_polygon, point)`.
  - Else: `extensions.ST_DWithin(point, service_center, service_radius_meters)`.

### 4.2 `public.estimate_ambulance_fare(p_pickup_lat double precision, p_pickup_lng double precision, p_destination_lat double precision, p_destination_lng double precision)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL` and not `service_role`.
  - `[ACCOUNT_SUSPENDED]` if not `service_role` and `NOT public.auth_is_active_user()`.
  - Validate coordinates non-null and within `[-90, 90]` / `[-180, 180]` (`[VALIDATION_ERROR]`).
  - Verify BOTH pickup and destination are inside the configured city service area via `public.is_point_in_service_area(...)`; else raise `[OUT_OF_SERVICE_AREA] Pickup or destination is outside the configured service area.`.
- **Calculation (Deterministic Integer Paise):**
  - `v_straight_meters := extensions.ST_Distance(v_pickup_geog, v_dest_geog);`
  - `v_distance_meters := GREATEST(0, round(v_straight_meters * settings.road_distance_multiplier)::integer);`
  - `v_estimated_fare := GREATEST(settings.minimum_fare_paise, settings.base_fare_paise + round((v_distance_meters::numeric / 1000.0) * settings.per_km_rate_paise)::integer);`
- **Return JSONB:**
  ```json
  {
    "estimated_distance_meters": 10000,
    "estimated_fare_paise": 10000,
    "per_km_rate_paise": 1000,
    "base_fare_paise": 0,
    "minimum_fare_paise": 0,
    "road_distance_multiplier": 1.0,
    "commission_rate_bps": 200,
    "emergency_phone": "+910000000000"
  }
  ```

### 4.3 `public.dispatch_next_booking_wave(p_booking_id uuid)` (Internal Helper)

- **Grants:** `service_role` ONLY (invoked internally inside `create_booking_and_dispatch_wave`, `reject_booking_offer`, and `process_expired_booking_offers`).
- **Behavior:**
  - Assumes caller holds (or acquires) `FOR UPDATE` lock on `public.bookings` for `p_booking_id`.
  - Only proceeds if `booking.status IN ('requested', 'offering') AND booking.assigned_rider_id IS NULL`.
  - If `booking.status = 'offering'` and there is still at least one `pending` offer with `expires_at > now()`, returns `{ "escalated": false, "reason": "pending_offers_still_active" }`.
  - Reads `service_settings` (`id = 1`).
  - Loops `v_wave` from `booking.current_wave + 1` up to `settings.max_offer_waves`:
    - Computes expanding search radius:
      - If `settings.max_offer_waves <= 1`: `v_radius := settings.max_matching_radius_meters`.
      - Else: `v_radius := round(settings.initial_matching_radius_meters + ((settings.max_matching_radius_meters - settings.initial_matching_radius_meters)::numeric * (v_wave - 1)) / (settings.max_offer_waves - 1))::integer`.
    - Selects up to `settings.offer_batch_size` nearest riders where:
      - `public.is_rider_dispatch_eligible(r.id) = true`
      - `extensions.ST_DWithin(rl.location, booking.pickup_location, v_radius)`
      - `NOT EXISTS (SELECT 1 FROM public.booking_offers bo WHERE bo.booking_id = p_booking_id AND bo.rider_id = r.id)`
      - Ordered by `extensions.ST_Distance(rl.location, booking.pickup_location) ASC, r.id ASC`.
    - If `>= 1` riders matched:
      - Inserts `booking_offers` (`booking_id`, `rider_id`, `wave_number = v_wave`, `distance_meters`, `status = 'pending'`, `expires_at = now() + make_interval(secs => settings.offer_timeout_seconds)`).
      - Updates `bookings` (`status = 'offering'`, `current_wave = v_wave`).
      - Inserts `booking_events` (`event_type = 'wave_dispatched'`, `from_status`, `to_status = 'offering'`, `actor_role = 'system'`, `metadata = { wave_number, radius_meters, offer_count }`).
      - Returns `{ "escalated": true, "status": "offering", "wave_number": v_wave, "offers": [...], "offered_rider_user_ids": [...] }`.
  - If all waves through `settings.max_offer_waves` find zero unoffered eligible riders:
    - Updates `bookings` (`status = 'no_rider_available'`, `current_wave = settings.max_offer_waves`).
    - Inserts `booking_events` (`event_type = 'no_rider_available'`, `from_status`, `to_status = 'no_rider_available'`, `actor_role = 'system'`).
    - Returns `{ "escalated": false, "status": "no_rider_available", "offers": [], "offered_rider_user_ids": [], "emergency_phone": settings.emergency_phone }`.

### 4.4 `public.create_booking_and_dispatch_wave(...)`

Parameters:

- `p_pickup_lat double precision`
- `p_pickup_lng double precision`
- `p_pickup_address text`
- `p_destination_lat double precision`
- `p_destination_lng double precision`
- `p_destination_address text`
- `p_payment_method public.ride_payment_method DEFAULT 'cash'`
- `p_pickup_landmark text DEFAULT NULL`
- `p_patient_name text DEFAULT NULL`
- `p_patient_phone text DEFAULT NULL`
- `p_emergency_notes text DEFAULT NULL`
- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  - Validate non-empty trimmed `p_pickup_address` and `p_destination_address`, valid `p_payment_method`, valid E.164 `p_patient_phone` if provided (`[VALIDATION_ERROR]`).
  - Call `estimate_ambulance_fare(...)` (enforces coordinate bounds & `OUT_OF_SERVICE_AREA`).
  - Check for existing active booking by `auth.uid()` (`status IN ('requested', 'offering', 'accepted', 'arrived_at_pickup', 'in_progress')`): if found, raise `[ACTIVE_BOOKING_EXISTS] You already have an active ambulance booking.` (also catch `23505` on `idx_bookings_one_active_per_user` and map to `[ACTIVE_BOOKING_EXISTS]`).
- **Behavior:**
  - Generates unique `booking_code`: `'DF-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD') || '-' || upper(substring(encode(extensions.gen_random_bytes(4), 'hex') from 1 for 6))`.
  - Computes `v_commission_paise := round((v_estimated_fare::numeric * v_commission_rate_bps) / 10000.0)::integer`.
  - Inserts `public.bookings` (`status = 'requested'`, `dispatch_mode = 'auto'`, `payment_method = p_payment_method`, `estimated_distance_meters`, `per_km_rate_paise_snapshot`, `base_fare_paise_snapshot`, `estimated_fare_paise`, `agreed_fare_paise = v_estimated_fare`, `commission_rate_bps_snapshot`, `commission_amount_paise = v_commission_paise`).
  - Inserts `booking_events` (`event_type = 'booking_created'`, `to_status = 'requested'`, `actor_id = auth.uid()`, `actor_role = 'user'`).
  - Invokes `public.dispatch_next_booking_wave(v_booking.id)` inside the same transaction.
  - Re-fetches updated `booking` row and returns JSONB:
    `{ "booking": <row>, "offers": <array>, "offered_rider_user_ids": <uuid array>, "emergency_phone": <text> }`.

### 4.5 `public.accept_booking_offer(p_offer_id uuid)`

- **Grants:** `authenticated`, `service_role`.
- **Deterministic Lock Ordering (Deadlock-Free):**
  1. `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
  2. Resolve caller's `v_caller_rider_id := public.auth_current_rider_id()`; if null raise `[RIDER_NOT_APPROVED]`.
  3. Read `booking_id` and `rider_id` from `public.booking_offers WHERE id = p_offer_id` (raise `[NOT_FOUND]` if absent). Verify `offer.rider_id = v_caller_rider_id` (else `[FORBIDDEN]`).
  4. **Acquire row locks in strict global order:**
     - `SELECT * FROM public.bookings WHERE id = v_booking_id FOR UPDATE` (serializes all competing riders on the same booking!)
     - `SELECT * FROM public.riders WHERE id = v_caller_rider_id FOR UPDATE`
     - `SELECT * FROM public.booking_offers WHERE id = p_offer_id FOR UPDATE`
- **In-Transaction Re-Verification:**
  1. `rider.approval_status <> 'approved'` -> `[RIDER_NOT_APPROVED]`
  2. `rider.is_dues_blocked = true OR rider.unpaid_cash_rides_count >= settings.max_unpaid_cash_rides` -> `[COMMISSION_DUES_LIMIT_REACHED]`
  3. Rider already holds another active booking (`status IN ('accepted', 'arrived_at_pickup', 'in_progress')`) -> `[RIDER_ALREADY_BUSY]`
  4. Rider has no fresh location (`updated_at < now() - make_interval(secs => settings.location_stale_seconds)`) -> `[RIDER_LOCATION_STALE]`
  5. Booking already assigned (`booking.assigned_rider_id IS NOT NULL` or `booking.status = 'accepted'`) or `offer.status = 'superseded'` -> `[BOOKING_ALREADY_ASSIGNED]`
  6. `booking.status <> 'offering'` -> `[INVALID_STATE_TRANSITION]`
  7. `offer.status = 'expired' OR offer.expires_at <= now()` -> `[OFFER_EXPIRED]`
  8. `offer.status <> 'pending'` -> `[INVALID_STATE_TRANSITION]`
- **Atomic Commit:**
  - Update `public.bookings`: `assigned_rider_id = v_caller_rider_id`, `status = 'accepted'`, `dispatch_mode = 'auto'`.
  - Update winning `public.booking_offers`: `status = 'accepted'`, `responded_at = now()`.
  - Update competing `public.booking_offers` for `v_booking_id` (`id <> p_offer_id AND status = 'pending'`): `status = 'superseded'`, `responded_at = now()`.
  - Insert `public.booking_events` (`event_type = 'offer_accepted'`, `from_status = 'offering'`, `to_status = 'accepted'`, `actor_id = auth.uid()`, `actor_role = 'rider'`, `metadata = { offer_id, rider_id }`).
  - Return `{ "booking": <updated row>, "offer": <updated row> }`.

### 4.6 `public.reject_booking_offer(p_offer_id uuid, p_reason text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Deterministic Lock Ordering:** Same order (`bookings` `FOR UPDATE` -> `booking_offers` `FOR UPDATE`).
- **Checks:** Caller active & owns `offer.rider_id` (`[FORBIDDEN]`); `offer.status = 'pending'` (if `expired` or `expires_at <= now()` -> `[OFFER_EXPIRED]`; if `superseded` -> `[BOOKING_ALREADY_ASSIGNED]`; else `[INVALID_STATE_TRANSITION]`).
- **Behavior:**
  - Updates offer: `status = 'rejected'`, `responded_at = now()`, `rejection_reason = NULLIF(trim(p_reason), '')`.
  - Logs `booking_events` (`event_type = 'offer_rejected'`, `actor_id = auth.uid()`, `actor_role = 'rider'`).
  - Checks if any other `pending` offers remain for `v_booking_id` with `expires_at > now()`. If zero remain and `booking.status = 'offering'`, invokes `public.dispatch_next_booking_wave(v_booking_id)`.
  - Returns `{ "offer": <row>, "escalation": <jsonb or null> }`.

### 4.7 `public.process_expired_booking_offers()` & `pg_cron`

- **Grants:** `service_role` ONLY (`PUBLIC`, `anon`, `authenticated` revoked).
- **Behavior:**
  - Atomically updates all `public.booking_offers` where `status = 'pending' AND expires_at <= now()` to `status = 'expired'`, `responded_at = now()`, collecting distinct `booking_id`s ordered by `booking_id ASC`.
  - For each affected `booking_id`: locks `bookings` `FOR UPDATE`; if `status = 'offering'` and zero `pending` offers remain, calls `public.dispatch_next_booking_wave(booking_id)`.
  - Returns `{ "expired_offers_count": <int>, "processed_bookings_count": <int>, "escalations": <jsonb array> }`.
- **`pg_cron` Registration:** Inside the migration, safely check `pg_available_extensions` for `pg_cron`; if available and not already scheduled, enable `pg_cron` and schedule `'dhairya-expire-booking-offers'` (`'30 seconds'` if supported by installed `pg_cron`, falling back to `'* * * * *'`) executing `SELECT public.process_expired_booking_offers();`. Always wrap scheduling defensively so local resets succeed cleanly across Supabase CLI versions while tests invoke `process_expired_booking_offers()` directly.

### 4.8 `public.cancel_booking(p_booking_id uuid, p_reason text DEFAULT NULL)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Role-Based Transition Rules:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL` and not `service_role`.
  - Lock `public.bookings` `FOR UPDATE` (`[NOT_FOUND]` if absent).
  - Resolve caller role on this booking:
    - If `service_role` or `public.auth_is_admin()`:
      - Role = `'admin'`, target status = `'cancelled_by_admin'`.
      - Allowed from: `requested`, `offering`, `no_rider_available`, `accepted`, `arrived_at_pickup`, `in_progress`.
      - Mandatory non-empty `p_reason` (`[VALIDATION_ERROR]`).
    - Else if `booking.user_id = auth.uid()`:
      - `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
      - Role = `'user'`, target status = `'cancelled_by_user'`.
      - Allowed from: `requested`, `offering`, `no_rider_available`, `accepted`, `arrived_at_pickup` (NOT `in_progress` or terminal -> `[INVALID_STATE_TRANSITION]`).
    - Else if `booking.assigned_rider_id IS NOT NULL AND booking.assigned_rider_id = public.auth_current_rider_id()`:
      - `[ACCOUNT_SUSPENDED]` if `NOT public.auth_is_active_user()`.
      - Role = `'rider'`, target status = `'cancelled_by_rider'`.
      - Allowed from: `accepted`, `arrived_at_pickup` (NOT `in_progress` or terminal -> `[INVALID_STATE_TRANSITION]`).
      - Mandatory non-empty `p_reason` (`[VALIDATION_ERROR]`).
    - Else: raise `[FORBIDDEN]`.
- **Behavior:**
  - Updates `bookings`: `status = v_target_status`, `cancelled_by = v_actor_id`, `cancellation_reason = NULLIF(trim(p_reason), '')`.
  - Supersedes any remaining `pending` `booking_offers` for `p_booking_id`.
  - Inserts `booking_events` (`event_type = 'booking_cancelled'`, `from_status`, `to_status = v_target_status`, `actor_id`, `actor_role`).
  - If `actor_role = 'admin'`, writes `audit_logs` (`action = 'booking.cancelled_by_admin'`, `entity_type = 'booking'`, `entity_id = p_booking_id`).
  - Returns `{ "booking": <row>, "cancelled_by_role": <text> }`.

### 4.9 `public.admin_assign_or_reassign_rider(p_booking_id uuid, p_rider_id uuid, p_reason text)`

- **Grants:** `authenticated`, `service_role`.
- **Authorization & Validation:**
  - Active Admin or `service_role` only (`[AUTH_REQUIRED]` / `[FORBIDDEN]`).
  - Reject null `p_booking_id`, null `p_rider_id`, or empty/whitespace `p_reason` (`[VALIDATION_ERROR]`).
  - Lock `public.bookings` (`p_booking_id`) `FOR UPDATE` (`[NOT_FOUND]`), then lock `public.riders` (`p_rider_id`) `FOR UPDATE` (`[NOT_FOUND]`).
  - Validate `booking.status IN ('requested', 'offering', 'no_rider_available', 'accepted', 'arrived_at_pickup')` (else `[INVALID_STATE_TRANSITION]`).
  - Validate `booking.assigned_rider_id IS DISTINCT FROM p_rider_id` (else `[CONFLICT] Rider is already assigned to this booking.`).
  - Validate target rider's `profiles.account_status = 'active'` (`[ACCOUNT_SUSPENDED]`), `riders.approval_status = 'approved'` (`[RIDER_NOT_APPROVED]`), and rider has NO active booking (`status IN ('accepted', 'arrived_at_pickup', 'in_progress')` -> `[RIDER_ALREADY_BUSY]`).
- **Behavior:**
  - Marks all `pending` `booking_offers` for `p_booking_id` as `superseded` (`responded_at = now()`).
  - Records `v_prev_rider_id := booking.assigned_rider_id`, `v_is_reassignment := (v_prev_rider_id IS NOT NULL)`.
  - Updates `public.bookings`: `assigned_rider_id = p_rider_id`, `status = 'accepted'`, `dispatch_mode = 'manual_admin'`, `arrived_at = NULL` (clears stale arrival timestamp if reassigned from `arrived_at_pickup`).
  - Inserts `public.booking_events` (`event_type = CASE WHEN v_is_reassignment THEN 'admin_reassigned_rider' ELSE 'admin_assigned_rider' END`, `from_status`, `to_status = 'accepted'`, `actor_id`, `actor_role = 'admin'`, `metadata = { previous_rider_id, new_rider_id, reason }`).
  - Calls `public.write_audit_log(...)` (`action = CASE WHEN v_is_reassignment THEN 'booking.reassigned' ELSE 'booking.manual_assigned' END`, `entity_type = 'booking'`, `entity_id = p_booking_id`, before/after snapshot, `reason`).
  - Returns `{ "booking": <row>, "previous_rider_id": v_prev_rider_id, "new_rider_id": p_rider_id, "is_reassignment": v_is_reassignment }`.

---

## 5. Edge Function Contracts

Configure `verify_jwt = false` in `supabase/config.toml` for all 4 Edge Functions below and enforce JWT inside each handler via `requireAuthenticatedUser(req)` so unauthenticated requests always receive the canonical `401 AUTH_REQUIRED` JSON envelope.

### 5.1 `POST /functions/v1/create-booking`

- Pipeline:
  1. `createEdgeHandler({ methods: ['POST'] })`
  2. `requireAuthenticatedUser(req)` + `requireIdempotencyKey(req)` + Zod validate `createBookingSchema` (normalizing optional `patient_phone` via `normalizeIndianPhone`).
  3. Wrap in `withIdempotency(serviceClient, { actorId: user.id, scope: 'create_booking', key, payload })`.
  4. Invoke `userClient.rpc('create_booking_and_dispatch_wave', ...)`.
  5. Log structured dispatch event (`booking.dispatched` / `booking.no_rider_available`) ready for Phase 9 FCM wiring.
  6. Return HTTP `201` with `{ booking, offers, offered_rider_user_ids, emergency_phone }`.

### 5.2 `POST /functions/v1/respond-booking-offer`

- Pipeline:
  1. `requireAuthenticatedUser(req)` + Zod validate `respondBookingOfferSchema` (`{ offer_id, action: 'accept' | 'reject', reason? }`).
  2. If `action === 'accept'`: invoke `userClient.rpc('accept_booking_offer', { p_offer_id: offer_id })`.
  3. If `action === 'reject'`: invoke `userClient.rpc('reject_booking_offer', { p_offer_id: offer_id, p_reason: reason ?? null })`.
  4. Return HTTP `200` with RPC result.

### 5.3 `POST /functions/v1/cancel-booking`

- Pipeline:
  1. `requireAuthenticatedUser(req)` + Zod validate `cancelBookingSchema` (`{ booking_id, reason? }`).
  2. Invoke `userClient.rpc('cancel_booking', { p_booking_id: booking_id, p_reason: reason ?? null })`.
  3. Return HTTP `200` with `{ booking, cancelled_by_role }`.

### 5.4 `POST /functions/v1/admin-assign-rider`

- Pipeline:
  1. `requireAuthenticatedUser(req)` + Zod validate `adminAssignRiderSchema` (`{ booking_id, rider_id, reason }`).
  2. Invoke `userClient.rpc('admin_assign_or_reassign_rider', { p_booking_id: booking_id, p_rider_id: rider_id, p_reason: reason })`.
  3. Return HTTP `200` with `{ booking, previous_rider_id, new_rider_id, is_reassignment }`.

---

## 6. `@workspace/shared` Contracts

Create `packages/shared/src/schemas/booking.ts` and re-export from `packages/shared/src/schemas/index.ts` and `packages/shared/src/index.ts`:

- `estimateAmbulanceFareSchema`
- `fareEstimateResponseSchema`
- `createBookingSchema` (`pickup: coordinateSchema`, `pickup_address`, `pickup_landmark?`, `destination: coordinateSchema`, `destination_address`, `payment_method: z.enum(RIDE_PAYMENT_METHODS).default('cash')`, `patient_name?`, `patient_phone?`, `emergency_notes?`)
- `respondBookingOfferSchema` (`offer_id`, `action: z.enum(['accept', 'reject'])`, `reason?`)
- `cancelBookingSchema` (`booking_id`, `reason?`)
- `adminAssignRiderSchema` (`booking_id`, `rider_id`, `reason` min 3 chars)
- Export all inferred TypeScript types.

---

## 7. Security, Concurrency & Edge-Case Verification Matrix

| Scenario                                                                                                                          | Expected Behavior                                                                                                                                                                                         |
| :-------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pickup or destination outside configured city radius                                                                              | `400 OUT_OF_SERVICE_AREA`                                                                                                                                                                                 |
| Admin changes `per_km_rate_paise` from ₹10/km (`1000`) to ₹15/km (`1500`)                                                         | `estimate_ambulance_fare` & new bookings reflect ₹15/km proportionally; existing booking's `per_km_rate_paise_snapshot` & `estimated_fare_paise` remain unchanged                                         |
| User creates booking with `Idempotency-Key` twice with identical payload                                                          | Replays cached `201` booking; zero duplicate DB rows                                                                                                                                                      |
| User reuses same `Idempotency-Key` with different destination                                                                     | `409 IDEMPOTENCY_CONFLICT`                                                                                                                                                                                |
| User with an active booking tries to create a second booking with a new `Idempotency-Key`                                         | `409 ACTIVE_BOOKING_EXISTS`                                                                                                                                                                               |
| Eligible riders at 1 km, 3 km, 4 km + blocked rider (dues cap) at 0.5 km + stale-GPS rider at 0.2 km                              | Blocked and stale riders are excluded; Wave 1 offers go strictly to nearest eligible riders ordered by PostGIS distance                                                                                   |
| Two offered riders call `respond-booking-offer` (`accept`) concurrently (`Promise.all`)                                           | Exactly **1** succeeds (`200`), booking assigned to winner, losing rider gets `409 BOOKING_ALREADY_ASSIGNED`, losing offer marked `superseded`                                                            |
| All Wave 1 riders reject their offers while another eligible rider sits within expanded Wave 2 radius                             | Automatically dispatches Wave 2 offer to unoffered rider; never re-offers Wave 1 riders                                                                                                                   |
| Wave offers time out (`expires_at <= now()`)                                                                                      | Late acceptance fails with `409 OFFER_EXPIRED`; `process_expired_booking_offers()` expires overdue offers, escalates waves, and transitions to `no_rider_available` with `emergency_phone` when exhausted |
| User cancels `offering` or `accepted` booking                                                                                     | Succeeds (`cancelled_by_user`), supersedes pending offers                                                                                                                                                 |
| User or rider tries to cancel an `in_progress` booking                                                                            | Rejected (`409 INVALID_STATE_TRANSITION`); active admin CAN cancel `in_progress` with reason (`cancelled_by_admin` + `audit_logs`)                                                                        |
| Rider cancels `accepted` booking without reason                                                                                   | Rejected (`400 VALIDATION_ERROR`)                                                                                                                                                                         |
| Non-admin calls `admin-assign-rider`                                                                                              | `403 FORBIDDEN`                                                                                                                                                                                           |
| Admin manually assigns a rider to `no_rider_available` booking and later reassigns from `arrived_at_pickup` to another free rider | Succeeds (`dispatch_mode = 'manual_admin'`), resets `arrived_at = NULL`, logs `booking_events` and `audit_logs`; rejects assigning a rider who already has an active ride (`409 RIDER_ALREADY_BUSY`)      |
| `anon` or `authenticated` calls `process_expired_booking_offers()` or `dispatch_next_booking_wave()` directly                     | Permission denied                                                                                                                                                                                         |

---

## 8. Acceptance Criteria (Definition of Done)

1. `pnpm supabase:reset` applies all Phase 1–6 migrations cleanly with zero SQL errors and 100% RLS enabled.
2. `pnpm db:types` regenerates `packages/shared/src/types/database.types.ts` including all Phase 6 RPC signatures.
3. `@workspace/shared` exports `booking.ts` schemas/types and passes typecheck + unit tests.
4. `deno check` passes on all 4 new Phase 6 Edge Functions (`create-booking`, `respond-booking-offer`, `cancel-booking`, `admin-assign-rider`).
5. Integration & concurrency tests (`supabase/tests/integration/booking_and_dispatch.test.ts`) verify every scenario in Section 7—including true concurrent `Promise.all` offer acceptance—against live local Supabase + served Edge Functions.
6. `pnpm backend:verify` exits with code `0` and zero files touched under `apps/web/`, `apps/mobile/`, or `packages/ui/`.
