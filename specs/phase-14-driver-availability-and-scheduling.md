# Phase 14 · Availability and scheduling

**Planned.** Prerequisite — verify [Phase 13](../tasks/phase-13.md) first. [Task tracker](../tasks/phase-14.md) · [Requirements](../docs/product-requirements.md) D2, U4

Compute feasible starts before collecting interest. Use private calendar details only for the owning driver and authorized operations.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

One calculation feeds eligibility, later slot reads and confirmation. Never depend on an idle GPS ping.

### 14.1 Persist the calendar

Create weekly rules, exception intervals and schedule revisions. Implement set_driver_schedule, block_driver_availability and get_driver_calendar. Reject stale edits and changes removing commitments.

### 14.2 Calculate capacity

Implement the private slot calculation and eligibility predicate with configurable horizon, grid, speed and turnaround. Use local dates with UTC storage.

### 14.3 Prepare conflict protection

Introduce booking_schedule_blocks, temporal exclusions and legacy live-ride compatibility guards. Preserve prior uniqueness until confirmation is ready.

## Interval examples and edits

Use [slot calculation](../docs/driver-availability-and-scheduling.md) for all callers. Anchor the rolling horizon to the local date of the request query. Fit the complete occupied interval within working time, even if it ends the next day. A driver must have at least one viable start before receiving a request. Do not reveal a private appointment or reason for leave to the user.

For hours 08:00–18:00, a 150 km trip at the default settings needs 4.5 hours including turnaround. With an exception 12:00–13:00 there is no morning start that fits. The first afternoon option is 13:00 and the last is 13:30. A competing booking at 13:30 removes both options.

Support schedule changes with optimistic revision checks. Serialize a rule edit against confirmation so either the edit removes the free time or the committed booking prevents that edit.

## Contract and failure handling

Follow the [driver availability and scheduling](../docs/driver-availability-and-scheduling.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **14.1** Cover overnight hours, adjacent ranges, leave, expired exceptions and concurrent edits. Deny another driver's calendar.
- **14.2** At 150 km and default settings an 08:00 start occupies through 12:30. Verify previous-day spill, exact boundaries, no free starts and a busy driver with later availability.
- **14.3** Race overlapping intervals on the same rider and separately on the same vehicle. Exactly one succeeds per race. Adjacent and non-overlapping reservations pass.

## Compatibility and recovery

Disable new scheduling on exclusion failures. Preserve existing commitments. See [migration order](../docs/migration-roadmap.md).
