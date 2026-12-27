# Phase 17 tasks · User selection and booking confirmation

**Completed.** Prerequisite — verify [Phase 16](../tasks/phase-16.md) first. Read [the specification](../specs/phase-17-user-selection-and-booking-confirmation.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **17.1 Extend booking constraints**

  Add V2 status transitions, request and response links, scheduled times, vehicle, revision, snapshots and unique winner indexes. Scope existing active indexes and preserve legacy decoding.

  **Verify** — Reject mixed legacy/V2 links, mismatched vehicle or owner, two winners and duplicate confirmed bookings. Multiple future non-overlapping trips remain valid.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Added `supabase/migrations/20261224124000_phase17_booking_enum_values.sql` (`confirmed`, `driver_en_route`, `cancelled`, `no_show`) and `supabase/migrations/20261224124100_phase17_booking_constraints.sql` (`request_id`, `selected_response_id`, `ambulance_id`, `city_id`, `scheduled_start_at`, `expected_end_at`, `schedule_revision`, `cancelled_by_role`, `user_selected` dispatch mode, `chk_bookings_v2_link_integrity`, `chk_bookings_status_matches_model`, `idx_bookings_v2_one_per_request`, `idx_bookings_v2_one_per_response`, `validate_booking_v2_links()`, model-scoped legacy active indexes, cross-model live-journey unique partial indexes, updated `enforce_booking_state_machine()`, `record_booking_status_event()`, and legacy/V2 schedule-block live guards). Verified via `pnpm backend:verify` (`user_selection_and_booking_confirmation.test.ts` step `17.1` passed: rejects mixed legacy/V2 links/statuses, mismatched owner/vehicle/pending responses, two winners, and duplicate confirmed bookings while permitting multiple future non-overlapping confirmed bookings for the same user and driver).

- [x] **17.2 Confirm atomically**

  Implement confirm_selected_booking with ordered locks, deadline and eligibility checks, slot recalculation, schedule block, quote and commission snapshots, sibling closure, booking events and durable notices.

  **Verify** — Race two owners for a slot and two cards for one request. Exactly one wins each race. Replay a lost success. Only the chosen driver receives confirmation. A mismatched response, withdrawn card or expired request cannot win.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Added `supabase/migrations/20261224124200_phase17_confirm_selected_booking.sql` (`public.confirm_selected_booking()` with deterministic lock order `ambulance_requests -> request_recipients -> driver_responses -> riders -> ambulances -> booking_schedule_blocks`, idempotency replay before `REQUEST_CLOSED`, synchronous deadline expiry check, slot recalculation, `23P01` exclusion mapping to `SLOT_UNAVAILABLE`, frozen quote/commission snapshots, sibling closure without winner exposure, future `1440m`/`60m` reminders skipping elapsed triggers, and updated `public.get_my_requests()` returning linked `booking_id`). Verified via `pnpm backend:verify` (`user_selection_and_booking_confirmation.test.ts` both `17.2` steps passed: two-card race, two-user slot race leaving losing request `collecting`, idempotent replay without duplicate events/reminders, `IDEMPOTENCY_CONFLICT`, frozen rate preservation, `REQUEST_EXPIRED`, `RESPONSE_UNAVAILABLE`, and `get_my_requests().booking_id`).

- [x] **17.3 Manage changes**

  Add get_my_bookings, versioned reschedule_booking and actor-aware cancel_booking. Preserve the old slot on failed reschedule, replace reminders on success and release cancellation blocks.

  **Verify** — A competing reschedule has no partial effects. An eligible cancellation frees time immediately. Verify ownership, immutable price, rejection after departure for reschedules and fresh selection for a different driver.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`):** Added `supabase/migrations/20261224124300_phase17_booking_management.sql` (`public.get_my_bookings()`, `public.reschedule_booking()`, extended `public.cancel_booking()` preserving legacy behavior and releasing V2 `booking_schedule_blocks`, and updated `public.claim_due_notification_intents()`), updated `supabase/functions/cancel-booking/index.ts`, `supabase/functions/_shared/validation.ts`, `packages/shared/src/schemas/{booking,booking-v2}.ts`, and `packages/shared/src/__tests__/booking-v2-schemas.test.ts`. Verified via full `pnpm backend:verify` (`ok | 20 passed (87 steps) | 0 failed`, Deno unit tests `29 passed`, `database.types.ts` regenerated), `pnpm --filter @workspace/shared test` (`12 files | 103 passed`), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all passed with `service_settings.intake_mode` verified restored to `'legacy'` and zero changes in frozen app/UI packages).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 18](phase-18.md) only after all three items pass.
