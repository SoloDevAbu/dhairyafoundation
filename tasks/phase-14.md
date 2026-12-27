# Phase 14 tasks · Availability and scheduling

**Completed.** Prerequisite — verify [Phase 13](../tasks/phase-13.md) first. Read [the specification](../specs/phase-14-driver-availability-and-scheduling.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **14.1 Persist the calendar**

  Create weekly rules, exception intervals and schedule revisions. Implement set_driver_schedule, block_driver_availability and get_driver_calendar. Reject stale edits and changes removing commitments.

  **Verify** — Cover overnight hours, adjacent ranges, leave, expired exceptions and concurrent edits. Deny another driver's calendar.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223163611_phase14_driver_calendar_persistence.sql` (`riders.schedule_revision` protected by `guard_rider_protected_columns()` and exposed in `get_my_session_context()`, `driver_availability_rules`, `driver_availability_exceptions`, strict owner/admin SELECT RLS, `set_driver_schedule()`, `block_driver_availability()`, and `get_driver_calendar()` with `STALE_REVISION`, `INVALID_SCHEDULE`, `SCHEDULE_CONFLICT` with conflicting booking IDs, and `FORBIDDEN` cross-driver denial), plus `packages/shared/src/schemas/ambulance-v2.ts` schemas (`weeklyAvailabilityWindowSchema`, `setDriverScheduleSchema`, `blockDriverAvailabilitySchema`, `driverCalendarQuerySchema`). Verified via `pnpm backend:verify` (`driver_availability_and_scheduling.test.ts` step `14.1` passed).

- [x] **14.2 Calculate capacity**

  Implement the private slot calculation and eligibility predicate with configurable horizon, grid, speed and turnaround. Use local dates with UTC storage.

  **Verify** — At 150 km and default settings an 08:00 start occupies through 12:30. Verify previous-day spill, exact boundaries, no free starts and a busy driver with later availability.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223163700_phase14_capacity_and_slot_calculation.sql` (`service_settings` scheduling columns `calendar_timezone`, `calendar_horizon_days`, `slot_grid_minutes`, `turnaround_minutes`, `planning_speed_kmh`, `earliest_pickup_departure_minutes` excluded from `public_service_settings` and audited in `admin_update_service_settings()`; `private` schema with `private.compute_driver_free_multirange()`, `private.compute_driver_available_slots()`, and `private.has_driver_available_slot()`; updated `is_driver_v2_profile_eligible()`, `get_driver_v2_eligibility()`, and `set_request_availability()` removing `calendar_gated_until_phase_14` and requiring `working_hours_configured`; added `is_driver_v2_slot_eligible()` and authorized `preview_driver_available_slots()`), plus `packages/shared/src/constants/domain.ts`, `packages/shared/src/schemas/admin.ts`, and `packages/shared/src/schemas/ambulance-v2.ts` updates. Verified via `pnpm backend:verify` (`driver_availability_and_scheduling.test.ts` step `14.2` and `driver_registration_and_verification.test.ts` passed).

- [x] **14.3 Prepare conflict protection**

  Introduce booking_schedule_blocks, temporal exclusions and legacy live-ride compatibility guards. Preserve prior uniqueness until confirmation is ready.

  **Verify** — Race overlapping intervals on the same rider and separately on the same vehicle. Exactly one succeeds per race. Adjacent and non-overlapping reservations pass.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223163800_phase14_conflict_protection_and_guards.sql` (`btree_gist` in `extensions`, `booking_schedule_blocks` with `[)` bounded range checks, separate GiST exclusion constraints `booking_schedule_blocks_rider_excl`, `booking_schedule_blocks_vehicle_excl`, and `booking_schedule_blocks_user_excl` where `released_at IS NULL`, party/admin SELECT RLS, bidirectional legacy live-ride compatibility triggers `trg_booking_schedule_blocks_legacy_live_guard` and `trg_bookings_schedule_block_live_guard`, while preserving `idx_bookings_one_active_per_rider` and `idx_bookings_one_active_per_user`). Verified via full `pnpm backend:verify` (17 integration files / 77 steps passed, 0 failed; 28 Deno unit tests passed; 12 `@workspace/shared` test files / 103 tests passed), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all 0 errors).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 15](phase-15.md) only after all three items pass.
