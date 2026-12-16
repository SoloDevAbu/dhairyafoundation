# Phase 21 · Driver mobile and admin dashboard

**Planned.** Prerequisite — verify [Phase 20](../tasks/phase-20.md) first. [Task tracker](../tasks/phase-21.md) · [Requirements](../docs/product-requirements.md) D1–D3, A1–A2

Implement the driver workflow in Expo and the NGO console in the existing Next.js admin group.

Expo rider group, Next.js admin group and existing shared web primitives. Preserve public pages.

## Behavior and interfaces

Use shared contracts and existing web UI components. Restrict private data on the server.

### 21.1 Onboard drivers

Build registration, private document upload, moderated image upload, service selection, facilities, rate, working hours and rejection correction screens.

### 21.2 Operate the driver app

Implement request toggle, inbox, accept/reject/withdraw, waiting status, confirmation links, calendar, blocked dates, journey controls, earnings and dues.

### 21.3 Deliver the admin console

Implement review queues, user and driver controls, service configuration, request and booking timelines, complaints, delivery health and financial reports.

## Surface boundaries

| Surface | Primary views | Permission behavior |
|---|---|---|
| Driver onboarding | Evidence checklist, display previews, service coverage, equipment, rate, calendar | Owner-only upload paths, explicit review results and corrections |
| Driver inbox | Pending, awaiting user choice, closed | Coarse invitation projections only, no rival response data |
| Driver calendar | Upcoming work, blackouts, departure, completion, earnings | Exact assignment data only for authorized drivers |
| NGO dashboard | Applications, users, drivers, city configuration, request funnel, booking events, complaints, settlements | Current admin role checked on each protected operation, reason required for interventions |

Use one Expo app with a rider group and the existing web admin group. A notification received after a role switch must reload the actor's permitted view. Clear cached document previews and live locations on session change. Never place credentials or raw document paths in client analytics.

## Contract and failure handling

Follow the [admin operations](../docs/admin-operations.md), [state transitions](../docs/booking-state-machines.md), [V2 data model](../docs/database-design.md) and [API catalogue](../docs/api-contracts.md). Use authenticated projections and handle expiry, stale data and retries without creating duplicate mutations. Never place private payloads in telemetry.

## Acceptance scenarios

- **21.1** Verify each upload state, permission denial, invalid rate, pending review and successful resubmission. No private object appears on a comparison card.
- **21.2** Exercise offline inbox recovery, acceptance without assignment, selection and non-selection on separate devices, schedule conflicts and payment history.
- **21.3** Walk through approval, suspension, late trip and complaint resolution. Confirm role denial on direct navigation, keyboard access and redacted audit evidence.

## Compatibility and recovery

Disable faulty management actions without removing access to confirmed journeys. See [migration order](../docs/migration-roadmap.md).
