# Phase 17 · User selection and booking confirmation

**Planned.** Prerequisite — verify [Phase 16](../tasks/phase-16.md) first. [Task tracker](../tasks/phase-17.md) · [Requirements](../docs/product-requirements.md) U4, U5

Convert a valid accepted response and chosen start into exactly one scheduled booking.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

No inventory hold or second acceptance. On conflict return current availability without selecting a substitute.

### 17.1 Extend booking constraints

Add V2 status transitions, request and response links, scheduled times, vehicle, revision, snapshots and unique winner indexes. Scope existing active indexes and preserve legacy decoding.

### 17.2 Confirm atomically

Implement confirm_selected_booking with ordered locks, deadline and eligibility checks, slot recalculation, schedule block, quote and commission snapshots, sibling closure, booking events and durable notices.

### 17.3 Manage changes

Add get_my_bookings, versioned reschedule_booking and actor-aware cancel_booking. Preserve the old slot on failed reschedule, replace reminders on success and release cancellation blocks.

## Confirmation outcomes

| Condition after lock acquisition | Outcome |
|---|---|
| Same successful key and payload | Return original booking code, without duplicate reminders or events. |
| Owner tries another response after success | Return REQUEST_CLOSED and let the owner reload the booking. |
| Response revoked or wrong vehicle | Return RESPONSE_UNAVAILABLE without closing valid alternatives. |
| Current time reaches expiry | Return REQUEST_EXPIRED even if the cleanup job has yet to run. |
| Start unavailable or competing range committed | Return SLOT_UNAVAILABLE. Leave other valid choices intact. |
| All guards hold | Persist a single booking, resource interval, selected response and closure events. |

Treat material eligibility changes, current rate edits and schedule edits differently. A new driver rate alone never voids a frozen response. Check present approval and actual slot capacity. For rescheduling exclude the old block from the availability calculation and leave it untouched on failure. Compare the submitted schedule revision to prevent stale overwrites.

## Contract and failure handling

Follow the [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **17.1** Reject mixed legacy/V2 links, mismatched vehicle or owner, two winners and duplicate confirmed bookings. Multiple future non-overlapping trips remain valid.
- **17.2** Race two owners for a slot and two cards for one request. Exactly one wins each race. Replay a lost success. Only the chosen driver receives confirmation. A mismatched response, withdrawn card or expired request cannot win.
- **17.3** A competing reschedule has no partial effects. An eligible cancellation frees time immediately. Verify ownership, immutable price, rejection after departure for reschedules and fresh selection for a different driver.

## Compatibility and recovery

A conflict rolls back all writes. Re-read the booking by request before retrying. See [migration order](../docs/migration-roadmap.md).
