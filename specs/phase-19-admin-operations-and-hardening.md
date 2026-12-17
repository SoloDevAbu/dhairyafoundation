# Phase 19 · Admin operations and backend hardening

**Planned.** Prerequisite — verify [Phase 18](../tasks/phase-18.md) first. [Task tracker](../tasks/phase-19.md) · [Requirements](../docs/product-requirements.md) A1, A2

Provide the NGO with auditable operational controls and verify the complete backend before client work.

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI.

## Behavior and interfaces

Monitoring cannot grant assignment privileges. Preserve public donations, blood donation, receipts and enquiries.

### 19.1 Extend admin operations

Add city and facility management, paginated request monitoring, booking filters and no-show evidence. Extend driver, user, review, settings and complaint RPCs. Audit interventions.

### 19.2 Measure reliability

Report recipients, responses, first response time, confirmations, cancellations and disputes by city. Add delivery backlog, stale reminder and overlap alerts. Check indexes for broadcast and calendar reads.

### 19.3 Audit and rehearse

Test grants, RLS, media paths, realtime access, concurrency, legacy intake gates and ledger reconciliation. Prepare the retirement inventory and release evidence.

## Audit fixtures and outputs

For one city and date, create two submitted requests. Give one five accepted responses and one booking. Let the other expire. Expect two requests, five positive responses in the event history, one confirmation and 50% conversion. Count acceptance events once per response even after it changes to selected or not_selected. Bucket dates in Asia/Kolkata.

Test each management endpoint as anonymous, requester, unrelated authenticated user, driver, suspended admin and current admin. Check both direct reads and manipulated identifiers. A driver-role change in a client token cannot replace an authoritative account check. Review owner permissions and grants for every new relation and bucket.

Publish redacted results grouped by city, state and date. Do not expose exact addresses in dashboards or export private verification media.

## Contract and failure handling

Follow the [admin operations](../docs/admin-operations.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Keep grants and RLS explicit, test owner and unauthorized roles, validate shared inputs, and commit multi-table changes in one RPC. Deliver notifications only after commit.

## Acceptance scenarios

- **19.1** Exercise approve, reject, suspend, reactivate, service changes and missed pickup. A non-admin is denied. Suspension flags upcoming journeys and removes open interest.
- **19.2** A request with five accepts and one booking counts once in conversion. Failed pushes remain visible. Validate bounded queries on representative city data.
- **19.3** Require negative cross-user tests, complete backend verification and unchanged donation, receipt, blood, enquiry and historic booking fixtures. Keep production intake unchanged.

## Compatibility and recovery

Withhold client rollout on access or financial failures. Keep legacy operations available. See [migration order](../docs/migration-roadmap.md).
