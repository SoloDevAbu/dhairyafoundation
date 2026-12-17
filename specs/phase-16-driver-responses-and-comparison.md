# Phase 16 · Responses and comparison

**Planned.** Prerequisite — verify [Phase 15](../tasks/phase-15.md) first. [Task tracker](../tasks/phase-16.md) · [Requirements](../docs/product-requirements.md) U3, D2

Collect independent driver decisions and present only current accepted cards to the request owner.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

A positive response freezes rate and estimate. No booking, commission or calendar block exists at this point.

### 16.1 Record independent responses

Implement accept_request, reject_request and withdraw_response with expiry, eligibility and preview-rate checks. Expire invalid invitations, withdraw revoked interest and close if nobody remains.

### 16.2 Build comparison projections

Implement get_request_responses and get_ambulance_profile with approved media, verified facilities, aggregate feedback, frozen terms, category filters and stable sorting.

### 16.3 Deliver safe updates

Publish owner-scoped change signals, refresh after disconnect and revoke removed cards. Authorize get_available_slots by accepted response and request ownership.

## Selection invariants

| Event while comparing | Required behavior |
|---|---|
| Another driver accepts | Refresh cards and retain the current response ID. |
| Driver rate changes after acceptance | Keep the accepted rate. A stale preview before acceptance must be refreshed. |
| Driver withdraws, loses eligibility or opts out | Remove the card, invalidate the affected invitation and refresh any open slot picker. |
| Another trip consumes the chosen start | Remove the start on refresh. If no alternatives remain, return to comparison. |
| Parent closes | End comparison subscriptions and route the owner to the booking or terminal result. |

Restrict each accepted response to the invited vehicle. Sort ratings by descending average with unrated cards last, then by ID. Use one aggregate over completed reviews per driver so joining photos or facilities cannot multiply the review count. Explicitly test a driver querying a competing driver's response.

## Contract and failure handling

Follow the [user booking flow](../docs/user-booking-flow.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **16.1** Race five acceptances on one request. All five remain accepted. Rejection never selects a driver. All declines close early. Duplicate actions and late responses are safe.
- **16.2** Five accepting drivers yield five cards. Verify unrated display, signed media, identical distance and ₹3,000 at ₹20/km over 150 km. Later rate changes preserve accepted terms.
- **16.3** A withdrawn card disappears and cannot be booked. A stranger cannot read cards, device IDs, exact addresses, calendar details or verification files.

## Compatibility and recovery

Refresh from persisted response state if Realtime fails. Hide unauthorized or stale cards. See [migration order](../docs/migration-roadmap.md).
