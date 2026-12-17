# Phase 22 · End-to-end migration and launch

**Planned.** Prerequisite — verify [Phase 21](../tasks/phase-21.md) first. [Task tracker](../tasks/phase-22.md) · [Requirements](../docs/product-requirements.md) All

Verify every requirement end to end before switching the single intake path.

Release tests, migration controls and operating documentation. Keep production actions separate from automated verification.

## Behavior and interfaces

Use forward-only changes and retain the ability to service both generations of confirmed journeys.

### 22.1 Run the staging matrix

Run the acceptance matrix on linked staging with isolated fixtures and separate user, admin and driver sessions. Exercise retries, privacy, calendar races, failed push, demo payments and unrelated platform regressions.

### 22.2 Rehearse cutover and rollback

Exercise legacy to paused to v2 transitions, drain open offers and active transfers, preserve callbacks and history, then rehearse pausing V2 with a confirmed future booking.

### 22.3 Release and observe

After operational sign-off, follow the roadmap in production. Confirm live provider configuration, pause old writes, validate new intake, monitor and retire legacy creation only after reconciliation.

## Release gates

| Gate | Required evidence | Stop condition |
|---|---|---|
| Staging | [Acceptance matrix](../docs/requirements-traceability.md), identity and financial regressions, concurrency runs | Missing role tests, an unauthorized read or duplicate winner |
| Drain | Counts by status, event-adjusted balances and working callbacks | Any unresolved legacy commitment or unexplained difference |
| Activation | Current clients, reviewed coverage, live credentials, worker status and duty contact | Missing provider or recovery capability |
| Observation | First V2 confirmation, subsequent journey and payment reconciliation, delivery lag and support cases | Missing booking, privacy breach or accounting drift |

Record the NGO duty lead and technical release owner before activation. Keep service of confirmed journeys independent of the intake gate. Retain historical decoder coverage after removing obsolete creation routes.

## Contract and failure handling

Follow the [production readiness](../docs/production-readiness.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Use authenticated projections and handle expiry, stale data and retries without creating duplicate mutations. Never place private payloads in telemetry.

## Acceptance scenarios

- **22.1** Attach redacted run IDs, baseline comparisons, test results and unresolved issues. Require zero duplicate reservations, ledger differences or unauthorized reads.
- **22.2** Record before and after counts, active jobs, gates, client compatibility, restore drill and ability to complete preserved journeys. Resolve discrepancies before release.
- **22.3** Record release owner, timestamps, health metrics, rollback decision and archived retirement evidence. Stop intake on a hard failure and follow the recovery runbook.

## Compatibility and recovery

Pause intake on failure and follow the rollback procedure. Keep both histories readable. See [migration order](../docs/migration-roadmap.md).
