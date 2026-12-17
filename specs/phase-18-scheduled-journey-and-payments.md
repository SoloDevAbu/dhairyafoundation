# Phase 18 · Scheduled journeys, payments and feedback

**Planned.** Prerequisite — verify [Phase 17](../tasks/phase-17.md) first. [Task tracker](../tasks/phase-18.md) · [Requirements](../docs/product-requirements.md) U5, D3, A2

Connect scheduled commitments to authorized tracking, collection, fare changes and post-trip accountability.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

Preserve ledger idempotency, webhook signatures and the existing settlement path. Track only one active journey.

### 18.1 Run reminders and pickup

Schedule due reminders, add start_pickup and extend transition_ride_status, location updates and get_live_location. Check schedule revision and prevent concurrent live rides.

### 18.2 Reconcile cash and online journeys

Adapt cash completion, approved fare adjustments, order creation, webhook capture and dues checks to confirmed snapshots. Keep payment separate from booking.

### 18.3 Close the feedback loop

Require completed ownership for a single review. Recompute displayed ratings and support linked complaints, admin evidence and fare disputes.

## Event and financial reconciliation

| Trigger | Required effect |
|---|---|
| Booking created or time changed | Create reminders for future offsets under the current revision. Suppress stale versions at delivery. |
| Start pickup | Require assignment, valid departure window and no other live journey. Begin scoped tracking with a fresh fix. |
| Arrival and transport | Retain approved adjustments and audit progress. Stale coordinates show their timestamp rather than implied movement. |
| Cash completion | Stop location sharing, record reported amount, accrue dues once, allow later collection confirmation and dispute review. |
| Online completion | Stop sharing and permit the agreed payment order. Only a verified capture posts earnings and commission. |
| Cancellation or no-show | Stop sharing, suppress reminders and release the interval. Route anomalous captures to staff. |

Reuse the existing cash dues limit for new opportunities. A driver who reaches the cap after confirmation can fulfil their existing commitment unless suspended for another reason.

## Contract and failure handling

Follow the [pricing and fare policy](../docs/pricing-and-fare-policy.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **18.1** Skip elapsed and superseded reminders. Reject early departure. Show GPS only from en route through transport and revoke at termination. Flag late overlaps.
- **18.2** Exercise approved, rejected and expired adjustments, mismatched cash, duplicate captures, invalid HMAC, cancellation and settlement. Each eligible ride posts commission once.
- **18.3** Unauthorized and duplicate ratings fail. A first rating replaces New. Complaint resolution preserves the event and payment histories.

## Compatibility and recovery

Suspend faulty payment or reminder delivery and reconcile by event ID. Keep journey records. See [migration order](../docs/migration-roadmap.md).
