# Phase 15 tasks · Ambulance requests and broadcasting

**Pending.** Prerequisite — verify [Phase 14](../tasks/phase-14.md) first. Read [the specification](../specs/phase-15-ambulance-requests-and-broadcasting.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **15.1 Create the request**

  Add request, recipient and pending response relations, RLS, event links, expiry settings and create_ambulance_request. Validate both pins, compute distance once and enforce owner, idempotency and abuse limits.

  **Verify** — Duplicate submission returns one ID and one recipient set. Another open request is rejected. An invalid pickup never sends invitations.

- [ ] **15.2 Broadcast by pickup city**

  Resolve approved coverage and feasible slots. Commit recipients, invitations and notification intents together. Deliver via bounded Edge batches and expose list_incoming_requests.

  **Verify** — Ten eligible Pune drivers each receive an inbox entry. Include one without live GPS. Exclude another city, opted-out, unverified, blocked and unavailable drivers. Simulate invalid tokens and retry.

- [ ] **15.3 Close idle requests**

  Add get_my_requests, cancel_ambulance_request, expire_ambulance_requests and the request expiry job. Enforce the deadline synchronously too.

  **Verify** — Zero recipients closes immediately. A silent audience expires after the configured deadline. Repeated cleanup is safe. Retry creates a new ID only after closure.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 16](phase-16.md) only after all three items pass.
