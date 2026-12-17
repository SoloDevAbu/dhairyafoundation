# Phase 19 tasks · Admin operations and backend hardening

**Pending.** Prerequisite — verify [Phase 18](../tasks/phase-18.md) first. Read [the specification](../specs/phase-19-admin-operations-and-hardening.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **19.1 Extend admin operations**

  Add city and facility management, paginated request monitoring, booking filters and no-show evidence. Extend driver, user, review, settings and complaint RPCs. Audit interventions.

  **Verify** — Exercise approve, reject, suspend, reactivate, service changes and missed pickup. A non-admin is denied. Suspension flags upcoming journeys and removes open interest.

- [ ] **19.2 Measure reliability**

  Report recipients, responses, first response time, confirmations, cancellations and disputes by city. Add delivery backlog, stale reminder and overlap alerts. Check indexes for broadcast and calendar reads.

  **Verify** — A request with five accepts and one booking counts once in conversion. Failed pushes remain visible. Validate bounded queries on representative city data.

- [ ] **19.3 Audit and rehearse**

  Test grants, RLS, media paths, realtime access, concurrency, legacy intake gates and ledger reconciliation. Prepare the retirement inventory and release evidence.

  **Verify** — Require negative cross-user tests, complete backend verification and unchanged donation, receipt, blood, enquiry and historic booking fixtures. Keep production intake unchanged.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 20](phase-20.md) only after all three items pass.
