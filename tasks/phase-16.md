# Phase 16 tasks · Responses and comparison

**Pending.** Prerequisite — verify [Phase 15](../tasks/phase-15.md) first. Read [the specification](../specs/phase-16-driver-responses-and-comparison.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **16.1 Record independent responses**

  Implement accept_request, reject_request and withdraw_response with expiry, eligibility and preview-rate checks. Expire invalid invitations, withdraw revoked interest and close if nobody remains.

  **Verify** — Race five acceptances on one request. All five remain accepted. Rejection never selects a driver. All declines close early. Duplicate actions and late responses are safe.

- [ ] **16.2 Build comparison projections**

  Implement get_request_responses and get_ambulance_profile with approved media, verified facilities, aggregate feedback, frozen terms, category filters and stable sorting.

  **Verify** — Five accepting drivers yield five cards. Verify unrated display, signed media, identical distance and ₹3,000 at ₹20/km over 150 km. Later rate changes preserve accepted terms.

- [ ] **16.3 Deliver safe updates**

  Publish owner-scoped change signals, refresh after disconnect and revoke removed cards. Authorize get_available_slots by accepted response and request ownership.

  **Verify** — A withdrawn card disappears and cannot be booked. A stranger cannot read cards, device IDs, exact addresses, calendar details or verification files.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 17](phase-17.md) only after all three items pass.
