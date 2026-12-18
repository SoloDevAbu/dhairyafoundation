# Ambulance V2 · Implementation roadmap

**Documentation only.** The codebase contains the earlier dispatch model. No V2 migration or rollout is implied by this document. Start with [Phase 11](../tasks/phase-11.md). Use the [product requirements](product-requirements.md), [architecture](architecture.md), V2 sections of the [database](database-design.md) and [API](api-contracts.md), then the applicable spec and task list. Resolve conflicts by updating the decision record and affected contracts first.

## Implementation order

All phases are pending. Complete each tracker in dependency order. Backend phases 11–19 preserve the app freeze. Build client features in 20–21. Phase 22 verifies, switches and monitors intake.

| Phase | Specification | Checklist | Requirements |
|---|---|---|---|
| 11 | [Migration foundation](../specs/phase-11-booking-architecture-migration.md) | [Tasks 11.1–11.3](../tasks/phase-11.md) | U1–U5, D1–D3, A1–A2 |
| 12 | [Service cities and ambulance profiles](../specs/phase-12-service-locations-and-ambulance-profiles.md) | [Tasks 12.1–12.3](../tasks/phase-12.md) | D1, U1 |
| 13 | [Driver registration and verification](../specs/phase-13-driver-registration-and-verification.md) | [Tasks 13.1–13.3](../tasks/phase-13.md) | D1, A1 |
| 14 | [Availability and scheduling](../specs/phase-14-driver-availability-and-scheduling.md) | [Tasks 14.1–14.3](../tasks/phase-14.md) | D2, U4 |
| 15 | [Ambulance requests and broadcasting](../specs/phase-15-ambulance-requests-and-broadcasting.md) | [Tasks 15.1–15.3](../tasks/phase-15.md) | U1, U2 |
| 16 | [Responses and comparison](../specs/phase-16-driver-responses-and-comparison.md) | [Tasks 16.1–16.3](../tasks/phase-16.md) | U3, D2 |
| 17 | [User selection and booking confirmation](../specs/phase-17-user-selection-and-booking-confirmation.md) | [Tasks 17.1–17.3](../tasks/phase-17.md) | U4, U5 |
| 18 | [Scheduled journeys, payments and feedback](../specs/phase-18-scheduled-journey-and-payments.md) | [Tasks 18.1–18.3](../tasks/phase-18.md) | U5, D3, A2 |
| 19 | [Admin operations and backend hardening](../specs/phase-19-admin-operations-and-hardening.md) | [Tasks 19.1–19.3](../tasks/phase-19.md) | A1, A2 |
| 20 | [User mobile booking](../specs/phase-20-user-mobile-booking.md) | [Tasks 20.1–20.3](../tasks/phase-20.md) | U1–U5 |
| 21 | [Driver mobile and admin dashboard](../specs/phase-21-driver-mobile-and-admin-dashboard.md) | [Tasks 21.1–21.3](../tasks/phase-21.md) | D1–D3, A1–A2 |
| 22 | [End-to-end migration and launch](../specs/phase-22-end-to-end-migration-and-launch.md) | [Tasks 22.1–22.3](../tasks/phase-22.md) | All |

## Baseline disposition

Historical task marks record prior activity only. Do not run old reset or deploy instructions as migration steps.

| Original phase | Treatment |
|---|---|
| [01](../tasks/phase-01.md) | Retain backend foundations and platform boundaries. Add intake controls in 11. |
| [02](../tasks/phase-02.md) | Extend RLS, booking constraints and entities in 12–17. Preserve legacy schema history. |
| [03](../tasks/phase-03.md) | Keep authentication and role enforcement. Extend application review in 13. |
| [03b](../tasks/phase-03b.md) | Retain commission settings and ledger semantics. Replace global V2 pricing in 12, 16 and 17. |
| [04](../tasks/phase-04.md) | Extend onboarding, primary vehicles and calendar eligibility in 12–14. |
| [05](../tasks/phase-05.md) | Preserve payments and donations. Adapt fare snapshots and reconciliation in 17–18. |
| [06](../tasks/phase-06.md) | Supersede automatic assignment and waves with city invitations, comparison and selection in 15–17. |
| [07](../tasks/phase-07.md) | Replace immediate acceptance tracking with scheduled pickup and actual journey access in 18. |
| [08](../tasks/phase-08.md) | Retain explicit fare approval, complaints, ratings and disputes in 16 and 18–19. |
| [09](../tasks/phase-09.md) | Extend delivery for requests and reminders in 15–18. Preserve blood and SMS behavior. |
| [09b](../tasks/phase-09b.md) | Proposed, independent of V2: donation photo proof before a blood request is fulfilled ([ADR-013](decisions/013-blood-donation-proof.md)). |
| [09c](../tasks/phase-09c.md) | Draft, independent of V2: medical aid applications backend ([ADR-015](decisions/015-medical-aid-applications.md)). Built on local Supabase only, waiting for Abu's review. |
| [10](../tasks/phase-10.md) | Extend admin tools and rehearse migration in 19, 21 and 22. |

## Decision index

- [ADR-006 · Commission, pricing and online ride payments](decisions/006-commission-pricing-and-online-ride-payments.md)
- [ADR-007 · Separate requests from bookings](decisions/007-request-based-ambulance-booking.md)
- [ADR-008 · Pickup-city discovery](decisions/008-multi-city-driver-discovery.md)
- [ADR-009 · Driver comparison and user choice](decisions/009-driver-comparison-and-user-selection.md)
- [ADR-010 · Driver-defined pricing](decisions/010-driver-pricing-and-fare-estimation.md)
- [ADR-011 · Availability and scheduled confirmation](decisions/011-availability-and-scheduled-bookings.md)
- [ADR-012 · Forward-only migration from dispatch](decisions/012-legacy-dispatch-migration.md)
- [ADR-013 · Donation photo proof (proposed, blood)](decisions/013-blood-donation-proof.md)

## Cutover and recovery

1. **Baseline.** Record migration head, callers, open offers, active rides, payment/webhook references, ledger sums, unresolved disputes and donation/receipt counts. Verify backups and restore drill. Keep `legacy` intake as the initial setting.
2. **Expand.** Apply forward-only additive migrations in order on staging. Reuse IDs. Import existing vehicle identifiers for explicit review. Require verified city, category, facilities, display images, rate and calendar before opt-in. Never infer approval or invent past requests. Preserve old offer and booking history.
3. **Rehearse.** Run the [test matrix](requirements-traceability.md), including old client rejection and both kinds of historical records. Verify a rollback with a future confirmed V2 booking. Reconcile unchanged records by ID and event-adjusted counts and sums.
4. **Pause and drain.** After release sign-off, set `paused` to block creation at RPC and Edge boundaries. Finish or expire outstanding offers, keep the old expiry job until drained, service active rides, and reconcile financial callbacks. Require zero open legacy journeys and offers before switching. Confirm compatible clients and reviewed city coverage.
5. **Switch.** Enable V2 workers and verify scoped reads. Change intake to `v2`. Reject direct and wrapped legacy creation and offer mutations with an upgrade message. Check notification backlog, response counts, conflict handling and first successful booking against [production readiness](production-readiness.md).
6. **Retire.** After a clean reconciliation and sign-off, disable old offer cron, wave creation, first acceptance, escalation and manual assignment paths. Remove obsolete execution grants and client routing in forward migrations. Preserve historical status decoding, ledger, complaint and webhook paths.

**Recovery.** On double assignment, privacy failure, lost committed booking or unexplained financial variance, pause intake immediately. Stop unsafe sends, keep valid commitments visible, reconcile retries and recover through a forward fix. Resume legacy intake only before retirement, after all V2 commitments have drained and legacy guards pass. Otherwise keep intake paused with NGO assistance. Do not reset hosted data, delete history or silently translate a booking into another model.
