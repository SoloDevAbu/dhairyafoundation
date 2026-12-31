# Phase 21 tasks · Driver mobile and admin dashboard

**Pending.** Prerequisite — verify [Phase 20](../tasks/phase-20.md) first. Read [the specification](../specs/phase-21-driver-mobile-and-admin-dashboard.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Expo rider group, Next.js admin group and existing shared web primitives. Preserve public pages. Consult the repository architecture skill, Expo project structure, Expo Router, React Native and React best practices, plus the installed Next.js guide.

## Verification after each task

Run `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` after each task. Exercise the scenario on Android and iOS against staging. Mobile has no package build script. Verify mobile bundling with a staging Expo export for Android and iOS. For admin changes also run `pnpm --filter web typecheck`, `pnpm --filter web lint` and `pnpm --filter web build`. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for applicable workspaces.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

> **Status 2026-12-27 — code written, scenarios not exercised.** 21.1, 21.2 and the coverage, approval, request, booking and dashboard parts of 21.3 call the V2 backend. Passed: mobile typecheck and lint, Expo export for Android and iOS, web typecheck, lint, tests and build. The items stay open because nothing was run signed in on staging. A blocked day can be reopened from the driver calendar since 2026-12-31 (`unblock_driver_availability`, B02); not yet run on a phone. Paying dues needs Razorpay checkout in the app.

- [ ] **21.1 Onboard drivers**

  Build registration, private document upload, moderated image upload, service selection, facilities, rate, working hours and rejection correction screens.

  **Verify** — Verify each upload state, permission denial, invalid rate, pending review and successful resubmission. No private object appears on a comparison card.

- [ ] **21.2 Operate the driver app**

  Implement request toggle, inbox, accept/reject/withdraw, waiting status, confirmation links, calendar, blocked dates, journey controls, earnings and dues.

  **Verify** — Exercise offline inbox recovery, acceptance without assignment, selection and non-selection on separate devices, schedule conflicts and payment history.

- [ ] **21.3 Deliver the admin console**

  Implement review queues, user and driver controls, service configuration, request and booking timelines, complaints, delivery health and financial reports.

  **Verify** — Walk through approval, suspension, late trip and complaint resolution. Confirm role denial on direct navigation, keyboard access and redacted audit evidence.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 22](phase-22.md) only after all three items pass.
