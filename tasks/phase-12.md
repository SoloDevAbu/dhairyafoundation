# Phase 12 tasks · Service cities and ambulance profiles

**Pending.** Prerequisite — verify [Phase 11](../tasks/phase-11.md) first. Read [the specification](../specs/phase-12-service-locations-and-ambulance-profiles.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **12.1 Resolve service cities**

  Add service_cities and driver_service_locations, active membership indexes, point validation, list_service_cities and resolve_service_city. Seed synthetic test boundaries only.

  **Verify** — Pune pickup resolves even when Mumbai has no coverage. Outside and ambiguous pins produce distinct errors. Duplicate memberships cannot multiply invitations.

- [ ] **12.2 Model vehicle identity and facilities**

  Allocate an owned pending rider identity for new applicants without granting driver privileges. Add ambulances, facility catalogue and assignments, primary vehicle constraints and registration RPCs. Map old vehicle identifiers into a pending review list. Keep historical type values.

  **Verify** — Reject duplicate registrations and duplicate active primaries. Check Basic, Medium and Advanced categories with separate facility sets.

- [ ] **12.3 Store individual rates**

  Add positive integer driver rates, shared validation, update_driver_rate and restricted grants. Keep global fields for prior rides only.

  **Verify** — Reject zero, negative, excessive precision and cross-driver edits. Two drivers can save different prices on the same route.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 13](phase-13.md) only after all three items pass.
