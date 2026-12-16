# Phase 18 tasks · Scheduled journeys, payments and feedback

**Pending.** Prerequisite — verify [Phase 17](../tasks/phase-17.md) first. Read [the specification](../specs/phase-18-scheduled-journey-and-payments.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **18.1 Run reminders and pickup**

  Schedule due reminders, add start_pickup and extend transition_ride_status, location updates and get_live_location. Check schedule revision and prevent concurrent live rides.

  **Verify** — Skip elapsed and superseded reminders. Reject early departure. Show GPS only from en route through transport and revoke at termination. Flag late overlaps.

- [ ] **18.2 Reconcile cash and online journeys**

  Adapt cash completion, approved fare adjustments, order creation, webhook capture and dues checks to confirmed snapshots. Keep payment separate from booking.

  **Verify** — Exercise approved, rejected and expired adjustments, mismatched cash, duplicate captures, invalid HMAC, cancellation and settlement. Each eligible ride posts commission once.

- [ ] **18.3 Close the feedback loop**

  Require completed ownership for a single review. Recompute displayed ratings and support linked complaints, admin evidence and fare disputes.

  **Verify** — Unauthorized and duplicate ratings fail. A first rating replaces New. Complaint resolution preserves the event and payment histories.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 19](phase-19.md) only after all three items pass.
