# Phase 15 · Ambulance requests and broadcasting

**Planned.** Prerequisite — verify [Phase 14](../tasks/phase-14.md) first. [Task tracker](../tasks/phase-15.md) · [Requirements](../docs/product-requirements.md) U1, U2

Persist a route and invite every eligible driver once. Keep the existing dispatch path gated until cutover.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

One request owns a fixed recipient set. Device delivery is independent of recipient eligibility.

### 15.1 Create the request

Add request, recipient and pending response relations, RLS, event links, expiry settings and create_ambulance_request. Validate both pins, compute distance once and enforce owner, idempotency and abuse limits.

### 15.2 Broadcast by pickup city

Resolve approved coverage and feasible slots. Commit recipients, invitations and notification intents together. Deliver via bounded Edge batches and expose list_incoming_requests.

### 15.3 Close idle requests

Add get_my_requests, cancel_ambulance_request, expire_ambulance_requests and the request expiry job. Enforce the deadline synchronously too.

## Request delivery contract

1. Authenticate the owner and replay identical completed requests before applying new-request limits. Distinguish the route request ID from the transport correlation ID.
2. Validate locations and take a single distance snapshot. Derive the recipient set from the pickup city inside the transaction. Write a pending response, inbox entry and delivery intent per distinct recipient. A later profile activation does not join an existing broadcast.
3. Commit before contacting FCM. On transient interruption, retry pending deliveries by intent ID. Before sending, check whether the request and invitation are still open. Never issue replacement offers solely because a device failed.
4. Use the persisted deadline in every mutation. A cancelled request invalidates pending and accepted responses. A late expiration job cannot reopen it.

The Phase 15 inbox exposes only approximate route labels and current estimate previews. The request owner's private address record is never the driver subscription payload.

## Contract and failure handling

Follow the [notification matrix](../docs/notification-matrix.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **15.1** Duplicate submission returns one ID and one recipient set. Another open request is rejected. An invalid pickup never sends invitations.
- **15.2** Ten eligible Pune drivers each receive an inbox entry. Include one without live GPS. Exclude another city, opted-out, unverified, blocked and unavailable drivers. Simulate invalid tokens and retry.
- **15.3** Zero recipients closes immediately. A silent audience expires after the configured deadline. Repeated cleanup is safe. Retry creates a new ID only after closure.

## Compatibility and recovery

Pause new intake and resume unsent intents by recipient ID without creating another request. See [migration order](../docs/migration-roadmap.md).
