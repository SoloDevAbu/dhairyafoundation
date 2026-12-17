# Phase 12 · Service cities and ambulance profiles

**Planned.** Prerequisite — verify [Phase 11](../tasks/phase-11.md) first. [Task tracker](../tasks/phase-12.md) · [Requirements](../docs/product-requirements.md) D1, U1

Replace the single pickup boundary with city membership. Preserve intercity destinations and separate capabilities from category.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

New vehicles remain pending until Phase 13. Never infer verified capabilities from a legacy type.

### 12.1 Resolve service cities

Add service_cities and driver_service_locations, active membership indexes, point validation, list_service_cities and resolve_service_city. Seed synthetic test boundaries only.

### 12.2 Model vehicle identity and facilities

Allocate an owned pending rider identity for new applicants without granting driver privileges. Add ambulances, facility catalogue and assignments, primary vehicle constraints and registration RPCs. Map old vehicle identifiers into a pending review list. Keep historical type values.

### 12.3 Store individual rates

Add positive integer driver rates, shared validation, update_driver_rate and restricted grants. Keep global fields for prior rides only.

## Data ownership

An administrator maintains city boundaries and the facility catalogue. Use reviewed fixture rows until Phase 19 adds management operations. Pickup on a shared border must return AMBIGUOUS_CITY when both boundaries match. Never silently choose the nearest city. Keep the original address and coordinates for booked journeys.

Each registration belongs to one driver and uses one normalized vehicle number. Permit pending registration and rate entry for authenticated applicants before account approval. Activation requires review in Phase 13. An applicant with a conflicting registration must go through admin review. Do not transfer another owner's vehicle.

The client labels Basic, Medium and Advanced are distinct from the old patient_transport, basic_life_support and advanced_life_support values. Require an explicit reviewed category for each imported vehicle.

## Contract and failure handling

Follow the [driver registration and booking flow](../docs/driver-registration-and-booking-flow.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **12.1** Pune pickup resolves even when Mumbai has no coverage. Outside and ambiguous pins produce distinct errors. Duplicate memberships cannot multiply invitations.
- **12.2** Reject duplicate registrations and duplicate active primaries. Check Basic, Medium and Advanced categories with separate facility sets.
- **12.3** Reject zero, negative, excessive precision and cross-driver edits. Two drivers can save different prices on the same route.

## Compatibility and recovery

Deactivate unverified coverage while retaining application and vehicle history. See [migration order](../docs/migration-roadmap.md).
