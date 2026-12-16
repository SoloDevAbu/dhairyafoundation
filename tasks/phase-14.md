# Phase 14 tasks · Availability and scheduling

**Pending.** Prerequisite — verify [Phase 13](../tasks/phase-13.md) first. Read [the specification](../specs/phase-14-driver-availability-and-scheduling.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **14.1 Persist the calendar**

  Create weekly rules, exception intervals and schedule revisions. Implement set_driver_schedule, block_driver_availability and get_driver_calendar. Reject stale edits and changes removing commitments.

  **Verify** — Cover overnight hours, adjacent ranges, leave, expired exceptions and concurrent edits. Deny another driver's calendar.

- [ ] **14.2 Calculate capacity**

  Implement the private slot calculation and eligibility predicate with configurable horizon, grid, speed and turnaround. Use local dates with UTC storage.

  **Verify** — At 150 km and default settings an 08:00 start occupies through 12:30. Verify previous-day spill, exact boundaries, no free starts and a busy driver with later availability.

- [ ] **14.3 Prepare conflict protection**

  Introduce booking_schedule_blocks, temporal exclusions and legacy live-ride compatibility guards. Preserve prior uniqueness until confirmation is ready.

  **Verify** — Race overlapping intervals on the same rider and separately on the same vehicle. Exactly one succeeds per race. Adjacent and non-overlapping reservations pass.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 15](phase-15.md) only after all three items pass.
