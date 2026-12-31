# Phase 20 tasks · User mobile booking

**Pending.** Prerequisite — verify [Phase 19](../tasks/phase-19.md) first. Read [the specification](../specs/phase-20-user-mobile-booking.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Expo user group and its feature modules only. Record any missing API as a backend dependency. Consult the repository architecture skill, Expo project structure, Expo Router and React Native practices.

## Verification after each task

Run `pnpm --filter mobile typecheck` and `pnpm --filter mobile lint` after each task. Exercise the scenario on Android and iOS against staging. Mobile has no package build script. Verify mobile bundling with a staging Expo export for Android and iOS. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for applicable workspaces.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

> **Status 2026-12-27 — code written, scenarios not exercised.** 20.1–20.3 call the V2 backend. Passed: mobile typecheck and lint, Expo export for Android and iOS. The items stay open because no device run on staging was done (`intake_mode` is `legacy` there). Not built: Razorpay checkout in the app (cash only), reminder links, realtime channels (polling is used instead).

- [ ] **20.1 Submit and resume**

  Connect OTP, location review and one-tap request submission through a feature service. Show waiting, empty, cancelled, expired, unsupported and offline states with explicit retry.

  **Verify** — Double-tap and restart without duplicate broadcasts. Recover a pending request and display NGO contact on an unsupported route.

- [ ] **20.2 Compare and book**

  Render realtime cards, both images, facilities, ratings, rates and totals. Provide filters, response selection, available date then time, review, confirm and conflict recovery.

  **Verify** — Compare five responses. Keep selection stable after sorting. Revisit another driver when full. Recover a lost success and show one booking code without second approval.

- [ ] **20.3 Manage the trip**

  Add upcoming and past journeys, change and cancellation, reminder links, tracking, approved fare changes, payment, feedback and complaint views.

  **Verify** — Exercise cash and demo online journeys on both platforms. Verify screen reader labels, large text, reconnection and tracking removal after completion.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 21](phase-21.md) only after all three items pass.
