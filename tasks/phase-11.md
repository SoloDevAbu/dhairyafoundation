# Phase 11 tasks · Migration foundation

**Pending.** Prerequisite — review the [baseline inventory](../docs/migration-roadmap.md) and current contracts first. Read [the specification](../specs/phase-11-booking-architecture-migration.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **11.1 Inventory the legacy path**

  Trace create-booking, respond-booking-offer, manual assignment, cancellation, offer cron, triggers, partial unique indexes, RLS, Realtime and shared schemas to callers. Capture anonymized fixture counts by status and ledger totals.

  **Verify** — Reconcile a fixture with an open offer, an active ride, a completed cash trip and a captured online payment. Record each dependency and owner.

- [ ] **11.2 Introduce compatibility controls**

  Define legacy, paused and v2 intake modes in service settings. Default to legacy. Apply the gate inside creation RPCs and Edge entry points. Preserve service of existing trips.

  **Verify** — Exercise all modes including direct RPC calls. Paused rejects new writes while active progress and payment callbacks still work.

- [ ] **11.3 Version shared contracts**

  Define disjoint request, response and booking schemas, V2 failure codes and legacy decoding in @workspace/shared. Add parity and fixture tests.

  **Verify** — Old statuses still deserialize. Invalid cross-state transitions fail. No application dependency enters shared.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 12](phase-12.md) only after all three items pass.
