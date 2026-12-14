# Web Phases — Public Website & Admin Portal (`apps/web`)

This folder is the web-track equivalent of the backend `specs/` folder. The matching task checklists live in `web-tasks/`, and web decisions live in `web-specs/decisions/`.

- **Owner:** Raj (web) · Backend counterpart: Abu
- **Rules for every phase:** `web-specs/decisions/W-001-web-supabase-integration.md`
- **Web decisions:** [W-ADR-001](decisions/W-001-web-supabase-integration.md) (how the web talks to Supabase) · [W-ADR-002](decisions/W-002-rider-applications-mobile-only.md) (riders apply in the mobile app only; no `/become-rider` page)
- **Backend source of truth (read-only for web work):** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/environments.md`, `docs/decisions/001–005`

## Phase Roadmap

Each phase finishes one feature on **both** the public website and the admin portal.

| Phase | Spec                                                                                      | Tasks                                        | Needs backend              | Status                        |
| :---- | :---------------------------------------------------------------------------------------- | :------------------------------------------- | :------------------------- | :---------------------------- |
| W01   | [Foundation & Supabase connection](web-phase-01-foundation.md)                            | [web-phase-01](../web-tasks/web-phase-01.md) | Phase 1 ✅                 | ✅ Done                       |
| W02   | [Auth & Profiles](web-phase-02-auth-and-profiles.md)                                      | [web-phase-02](../web-tasks/web-phase-02.md) | Phase 3 ✅                 | Code done, live check pending |
| W03   | [Rider Management](web-phase-03-rider-management.md)                                      | [web-phase-03](../web-tasks/web-phase-03.md) | Phase 4 ✅                 | Code done, live check pending |
| W04   | [Payments & Donations](web-phase-04-payments-and-donations.md)                            | [web-phase-04](../web-tasks/web-phase-04.md) | Phase 5 ✅                 | Ready                         |
| W05   | [Ambulance Operations](web-phase-05-ambulance-operations.md)                              | [web-phase-05](../web-tasks/web-phase-05.md) | Phases 6–7 ✅              | Ready                         |
| W06   | [Fare Disputes, Feedback & Complaints](web-phase-06-fare-disputes-feedback-complaints.md) | [web-phase-06](../web-tasks/web-phase-06.md) | Phase 8 ✅                 | Ready                         |
| W07   | [Blood Donation & Enquiries](web-phase-07-blood-and-enquiries.md)                         | [web-phase-07](../web-tasks/web-phase-07.md) | Phase 9 ✅                 | Code done, live check pending |
| W08   | [Admin Dashboard & Settings](web-phase-08-admin-dashboard-and-settings.md)                | [web-phase-08](../web-tasks/web-phase-08.md) | Phase 10 ✅                | Draft — review spec           |
| W09   | [Medical Aid, Camps & Hospitals](web-phase-09-medical-aid-and-camps.md)                   | [web-phase-09](../web-tasks/web-phase-09.md) | New backend phase + ADR ⏳ | Draft — blocked               |
| W10   | [Production Readiness](web-phase-10-production-readiness.md)                              | [web-phase-10](../web-tasks/web-phase-10.md) | All of the above           | Draft                         |

### Current Status (2026-12-15)

- **W02:** code done; the five admin live checks in W2.9 (topbar data, users list, suspend, reactivate, non-admin blocked) are still to be run with an admin login.
- **W03:** W3.1 dropped (W-ADR-002). W3.2 done. W3.3–W3.6 code done on real data (Rider Approvals list + review page, documents verify/reject, approve/reject, Riders list + profile with dispatch checks, suspend/reactivate, live sidebar badge); browser checks pending. Staging has no uploaded rider documents and no pending applications yet, so document review needs a test application from the mobile app.
- **W07:** taken before W04–W06 at the owner's request (Razorpay not set up yet). Spec finalised against backend Phase 9. Public Request Blood / Become Donor / Contact forms, profile donor card, admin Blood Requests (status + emergency alert), Donors, Donor Applications (verification queue), Donor Matching, new Enquiries page and live sidebar badges are on real data; mock files removed. Request Blood rebuilt with shadcn Field components, centred, without "Needed by" and the Voice Support card. Guests can request blood without signing in (W07 spec §4.8). Typecheck, lint, 60 tests and build pass; live submissions and admin pages still to be checked (see `web-tasks/web-phase-07.md` "Done So Far").
- **W08:** backend Phase 10 is merged; re-check the spec against the final backend contracts before marking it Ready.
- **Shared admin building blocks** (reuse in later phases): `AdminPagination` (shadcn Pagination), `AdminBreadcrumbs` (shadcn Breadcrumb, built from the sidebar), `AdminSearch` (URL `?q=` search on shadcn InputGroup), `AdminFilterTabs` + `AdminListToolbar`, `AdminEmptyState`, `ReasonDialog` (confirm + reason + server action).
- **UI components:** install from shadcn/ui with the CLI when a component exists there (`AGENTS.md` convention 8). Forms use the shadcn **Field** family (the registry `form` item is empty). Newly generated files import `cn` from the `cn` package (shadcn's own, already a `packages/ui` dependency): keep it as generated.
- **Not part of any phase yet (UI only):** volunteer form `/become-volunteer` and admin Volunteers page (mock data; needs a backend table, RPC and email); Donate page redesign waits for Razorpay in W04.

## How to Run One Phase

1. Make sure the previous web phase is complete (all boxes ticked in its `web-tasks/` file).
2. Read `AGENTS.md`, `apps/web/AGENTS.md`, `web-specs/decisions/W-001-web-supabase-integration.md`, the phase spec, and the backend docs it lists. For Next.js code, read the guide in `apps/web/node_modules/next/dist/docs/` first.
3. Do the tasks in `web-tasks/web-phase-XX.md` **one at a time**, in order.
4. After each task run its verification commands (`pnpm --filter web typecheck`, `lint`, `test`, `build`, plus the browser check). Tick `[ ]` → `[x]` only when they pass.
5. If you find a backend gap or a spec mistake, write it in the spec's **Backend Gaps** section (or a new `web-specs/decisions/W-00X-*.md`) and tell Abu. Never edit `supabase/**` from a web phase.
6. Finish with the phase's Completion Report.

## Known Repository Notes

- `docs/decisions/006` is referenced by several backend docs (per-ride commission model) but the file does not exist yet.
- Admin modules for medical aid, camps, hospital directory and donor applications exist in the UI but have **no backend** yet (W09).
- Staging data is backend test data (e.g. "Phase6 Rider 1", "Phase4 Admin"); it shows up in the admin Users and Riders lists.
