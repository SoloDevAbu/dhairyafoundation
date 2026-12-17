# Phase 13 tasks · Driver registration and verification

**Pending.** Prerequisite — verify [Phase 12](../tasks/phase-12.md) first. Read [the specification](../specs/phase-13-driver-registration-and-verification.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **13.1 Separate private and display uploads**

  Extend private document registration for licence, Aadhaar, RC, permit and insurance. Implement separate versioned display portrait and vehicle uploads with ownership, MIME, size and moderation checks.

  **Verify** — Reject wrong-owner paths, unsupported content and missing required documents. Approved image URLs cannot access KYC objects.

- [ ] **13.2 Review applications**

  Bind vehicle, photo IDs, service city, rate and facilities to the application. Implement submit_driver_application and admin_review_driver using existing approval and audit primitives.

  **Verify** — Reject incomplete review, show specific reasons, allow corrected resubmission and preserve prior review events. Self-approval fails.

- [ ] **13.3 Centralize driver eligibility**

  Implement profile and dues checks plus set_request_availability with safe default off. Expose actionable reasons. Leave city-time eligibility gated until Phase 14.

  **Verify** — Pending, suspended, inactive, unverified and dues-blocked drivers cannot enable requests. Revocation disables new invitations without deleting history.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 14](phase-14.md) only after all three items pass.
