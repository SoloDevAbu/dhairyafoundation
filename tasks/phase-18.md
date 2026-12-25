# Phase 18 tasks · Scheduled journeys, payments and feedback

**Completed.** Prerequisite — verify [Phase 17](../tasks/phase-17.md) first. Read [the specification](../specs/phase-18-scheduled-journey-and-payments.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **18.1 Run reminders and pickup**

  Schedule due reminders, add start_pickup and extend transition_ride_status, location updates and get_live_location. Check schedule revision and prevent concurrent live rides.

  **Verify** — Skip elapsed and superseded reminders. Reject early departure. Show GPS only from en route through transport and revoke at termination. Flag late overlaps.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Added `supabase/migrations/20261224130000_phase18_reminders_pickup_and_tracking.sql` (`claim_due_notification_intents()` skipping/superseding elapsed pickup reminders, stale schedule revisions, and terminated/obsolete status intents; `public.start_pickup(p_booking_id, p_idempotency_key)` enforcing assigned approved/active driver, departure window via `earliest_pickup_departure_minutes`, single concurrent live journey across rider/vehicle/user, fresh GPS within `location_stale_seconds`, and surviving `requests_enabled = false` or post-confirmation `is_dues_blocked = true`; `public.transition_ride_status()` supporting V2 `driver_en_route -> arrived_at_pickup -> in_progress -> completed`, preserving unreleased completion blocks, detecting late-completion overlaps against later confirmed/active bookings and flagging `late_completion_overlap` events + `v2_late_completion_overlap` admin alert intents without cancelling either booking; updated `upsert_rider_location()`, `auth_can_view_rider_location()`, `get_active_ride_tracking()`, and added `public.get_live_location()`), updated `supabase/functions/update-ride-status/index.ts`, `supabase/functions/_shared/validation.ts`, `packages/shared/src/schemas/booking-v2.ts`, and `packages/shared/src/__tests__/booking-v2-schemas.test.ts`. Verified via `pnpm backend:verify` (`scheduled_journey_and_payments.test.ts` steps `18.1a`, `18.1b`, `18.1c` passed).

- [x] **18.2 Reconcile cash and online journeys**

  Adapt cash completion, approved fare adjustments, order creation, webhook capture and dues checks to confirmed snapshots. Keep payment separate from booking.

  **Verify** — Exercise approved, rejected and expired adjustments, mismatched cash, duplicate captures, invalid HMAC, cancellation and settlement. Each eligible ride posts commission once.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Added `supabase/migrations/20261224131000_phase18_v2_payments_fares_and_feedback.sql` (extended `trg_bookings_expire_pending_fare_change` for V2 `cancelled` & `no_show`; extended `request_fare_change()` & `respond_fare_change()` for V2 pre-completion statuses `confirmed`, `driver_en_route`, `arrived_at_pickup`, `in_progress` while blocking post-completion/terminal/initiated-or-captured online payments; updated `settle_ride_payment_capture()` to route anomalous captures on terminated bookings or duplicate booking captures to staff reconciliation with `anomalous_payment_capture` events, `audit_logs`, and admin alert intents without corrupting booking status or ledger; updated `submit_user_fare_confirmation()` with V2 event links), updated `transition_ride_status()` to set `requests_enabled = false` alongside `is_dues_blocked = true` on cash dues-cap hit without cancelling future confirmed bookings, and updated `supabase/functions/create-ride-payment-order/index.ts` to require `status = 'completed'` for V2 `user_selected` bookings (`409 INVALID_STATE_TRANSITION` prior to completion). Verified via `pnpm backend:verify` (`scheduled_journey_and_payments.test.ts` steps `18.2a` & `18.2b` plus legacy `payments_and_donations.test.ts`, `live_location_and_ride_lifecycle.test.ts`, and `fare_feedback_and_complaints.test.ts` passed).

- [x] **18.3 Close the feedback loop**

  Require completed ownership for a single review. Recompute displayed ratings and support linked complaints, admin evidence and fare disputes.

  **Verify** — Unauthorized and duplicate ratings fail. A first rating replaces New. Complaint resolution preserves the event and payment histories.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Verified `submit_ride_feedback()`, `submit_complaint()`, `admin_resolve_fare_dispute()` (updated with V2 `request_id`/`response_id` links on `booking_events`), and `admin_update_complaint()` on V2 `user_selected` bookings with 100% RLS assertion passing across all `public` tables. Verified via `pnpm backend:verify` (`scheduled_journey_and_payments.test.ts` step `18.3` passed: unauthorized and duplicate ratings rejected, first rating immediately updates `get_request_responses` & `get_ambulance_profile` from `null`/`0` (`New`) to `5`/`1`, and fare dispute + complaint resolution preserves `booking_events` and `rider_commission_ledger` histories), `pnpm --filter @workspace/shared test` (`12 files | 103 passed`), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (full `pnpm backend:verify` `21 passed (93 steps) | 0 failed`, `database.types.ts` regenerated, `intake_mode` restored to `'legacy'`, zero changes in frozen app/UI packages).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 19](phase-19.md) only after all three items pass.
