# Phase 11 · Migration foundation

**Planned.** Prerequisite — review the [baseline inventory](../docs/migration-roadmap.md) and current contracts first. [Task tracker](../tasks/phase-11.md) · [Requirements](../docs/product-requirements.md) U1–U5, D1–D3, A1–A2

Establish the current production dependencies before changing writes. Preserve every ledger, user, rider, booking and open journey.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

Gate rollout by intake mode. Keep legacy reads and payment handlers independently available.

### 11.1 Inventory the legacy path

Trace create-booking, respond-booking-offer, manual assignment, cancellation, offer cron, triggers, partial unique indexes, RLS, Realtime and shared schemas to callers. Capture anonymized fixture counts by status and ledger totals.

### 11.2 Introduce compatibility controls

Define legacy, paused and v2 intake modes in service settings. Default to legacy. Apply the gate inside creation RPCs and Edge entry points. Preserve service of existing trips.

### 11.3 Version shared contracts

Define disjoint request, response and booking schemas, V2 failure codes and legacy decoding in @workspace/shared. Add parity and fixture tests.

## Compatibility matrix

| Intake mode | Legacy create | V2 request and confirmation | Existing commitments |
|---|---|---|---|
| legacy | Enabled | Disabled | Read, progress, reconcile |
| paused | Disabled | Disabled | Read, progress, reconcile |
| v2 | Disabled | Enabled | Read, progress, reconcile |

Protect the gate on the server, even for old clients and direct RPCs. During a V2 pause, close outstanding requests by cancellation or expiry. Keep cancellations and changes to existing bookings available. A flag cannot enable an unfinished flow. Phase 11 verifies the gate in isolation. Exercise real V2 creation only when the corresponding RPCs exist.

Produce an inventory mapping each legacy function, cron entry, index, generated type and permission to retain, extend or retire. Store only redacted reconciliation totals and references to test runs.

## Contract and failure handling

Follow the [migration roadmap](../docs/migration-roadmap.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **11.1** Reconcile a fixture with an open offer, an active ride, a completed cash trip and a captured online payment. Record each dependency and owner.
- **11.2** Exercise all modes including direct RPC calls. Paused rejects new writes while active progress and payment callbacks still work.
- **11.3** Old statuses still deserialize. Invalid cross-state transitions fail. No application dependency enters shared.

## Compatibility and recovery

Keep intake on legacy if compatibility tests fail. Do not remove any callable handler. See [migration order](../docs/migration-roadmap.md).
