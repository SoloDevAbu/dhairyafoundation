# Phase 22 tasks · End-to-end migration and launch

**Pending.** Prerequisite — verify [Phase 21](../tasks/phase-21.md) first. Read [the specification](../specs/phase-22-end-to-end-migration-and-launch.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Release tests, migration controls and operating documentation. Keep production actions separate from automated verification. Consult the repository architecture skill, Supabase, Postgres, Turborepo and platform-specific skills for any affected surfaces.

## Verification after each task

For staging changes run `pnpm backend:verify`, `pnpm typecheck`, `pnpm lint` and `pnpm build` on the release candidate. For each rollout step verify the named scenario and runbook evidence. Never use the hosted verify pipeline as a production health probe.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [ ] **22.1 Run the staging matrix**

  Run the acceptance matrix on linked staging with isolated fixtures and separate user, admin and driver sessions. Exercise retries, privacy, calendar races, failed push, demo payments and unrelated platform regressions.

  **Verify** — Attach redacted run IDs, baseline comparisons, test results and unresolved issues. Require zero duplicate reservations, ledger differences or unauthorized reads.

- [ ] **22.2 Rehearse cutover and rollback**

  Exercise legacy to paused to v2 transitions, drain open offers and active transfers, preserve callbacks and history, then rehearse pausing V2 with a confirmed future booking.

  **Verify** — Record before and after counts, active jobs, gates, client compatibility, restore drill and ability to complete preserved journeys. Resolve discrepancies before release.

- [ ] **22.3 Release and observe**

  After operational sign-off, follow the roadmap in production. Confirm live provider configuration, pause old writes, validate new intake, monitor and retire legacy creation only after reconciliation.

  **Verify** — Record release owner, timestamps, health metrics, rollback decision and archived retirement evidence. Stop intake on a hard failure and follow the recovery runbook.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Archive release evidence and assign ongoing monitoring.
