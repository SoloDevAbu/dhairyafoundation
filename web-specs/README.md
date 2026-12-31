# Web Phases — Public Website & Admin Portal (`apps/web`)

This folder is the web-track equivalent of the backend `specs/` folder. The matching task checklists live in `web-tasks/`, and web decisions live in `web-specs/decisions/`.

- **Owner:** Raj (web) · Backend counterpart: Abu
- **Rules for every phase:** `web-specs/decisions/W-001-web-supabase-integration.md`
- **Web decisions:** [W-ADR-001](decisions/W-001-web-supabase-integration.md) (how the web talks to Supabase) · [W-ADR-002](decisions/W-002-rider-applications-mobile-only.md) (riders apply in the mobile app only; no `/become-rider` page) · [W-ADR-003](decisions/W-003-ambulance-v2-web-plan.md) (re-plan for Ambulance V2) · [W-ADR-004](decisions/W-004-mobile-vs-website-scope.md) (mobile = book ambulance + request blood; everything else on the website)
- **Backend source of truth (read-only for web work):** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/environments.md`, `docs/decisions/001–012`
- **Ambulance V2 (read before any ambulance work):** `docs/product-requirements.md`, `docs/migration-roadmap.md`, `docs/requirements-traceability.md`, `docs/booking-state-machines.md`, `docs/admin-operations.md`, `docs/pricing-and-fare-policy.md`, `docs/driver-availability-and-scheduling.md`, `docs/notification-matrix.md`, `specs/phase-21-driver-mobile-and-admin-dashboard.md` §21.3 (the web admin console)

## Mobile vs Website (W-ADR-004)

The **mobile app** does only two things for users: **book an ambulance** (full trip journey incl. trip payment, fare approval, rating, trip complaints) and **request blood**. Drivers also use the app. **Everything else is on the website**: donations and 80G receipts, become a donor, volunteers, medical help, camps, contact, user profile (donor status, donation history) and the whole admin portal.

## Ambulance V2 (merged from `main` on 2026-12-17)

The backend moved from automatic dispatch to request-based booking: a request reaches **all** eligible drivers in the pickup city, many may accept with their own ₹/km quote, and **only the user** picks a driver and a free time. Admins monitor and intervene with reasons but **never choose a driver** (no manual assign). Backend builds this in Phases 11–19 (app freeze), apps in 20–21, cutover in 22 (`legacy → paused → v2` intake). Today's live backend is still the legacy model. Impact on the web plan is recorded in [W-ADR-003](decisions/W-003-ambulance-v2-web-plan.md):

- **Unchanged:** W02, W04, W07, W09. W03 stays valid on the legacy backend.
- **W05 rewritten** as the V2 Ambulance Operations console (requests monitor, bookings board, timelines, cancel, no-show). Manual assign/reassign and live-riders view dropped.
- **New W11** — Service Coverage & Driver Verification (cities, facilities, V2 driver review). Runs before V2 W05.
- **W06** keeps disputes/complaints/ratings; no longer waits for W05. **W08** labels global pricing "Legacy" and adds V2 settings and city funnel. **W10** adds V2 public copy and cutover checks.

## Phase Roadmap

Each phase finishes one feature on **both** the public website and the admin portal.

| Phase | Spec                                                                                      | Tasks                                        | Needs backend              | Status                        |
| :---- | :---------------------------------------------------------------------------------------- | :------------------------------------------- | :------------------------- | :---------------------------- |
| W01   | [Foundation & Supabase connection](web-phase-01-foundation.md)                            | [web-phase-01](../web-tasks/web-phase-01.md) | Phase 1 ✅                 | ✅ Done                       |
| W02   | [Auth & Profiles](web-phase-02-auth-and-profiles.md)                                      | [web-phase-02](../web-tasks/web-phase-02.md) | Phase 3 ✅                 | Code done, live check pending |
| W03   | [Rider Management](web-phase-03-rider-management.md)                                      | [web-phase-03](../web-tasks/web-phase-03.md) | Phase 4 ✅                 | Code done, live check pending |
| W04   | [Payments & Donations](web-phase-04-payments-and-donations.md)                            | [web-phase-04](../web-tasks/web-phase-04.md) | Phase 5 ✅                 | Ready                         |
| W05   | [Ambulance Operations (V2)](web-phase-05-ambulance-operations.md)                         | [web-phase-05](../web-tasks/web-phase-05.md) | V2 Phases 15–19 ⏳         | Blocked — rewritten for V2    |
| W06   | [Fare Disputes, Feedback & Complaints](web-phase-06-fare-disputes-feedback-complaints.md) | [web-phase-06](../web-tasks/web-phase-06.md) | Phase 8 ✅                 | Ready (V2 notes added)        |
| W07   | [Blood Donation & Enquiries](web-phase-07-blood-and-enquiries.md)                         | [web-phase-07](../web-tasks/web-phase-07.md) | Phase 9 ✅                 | Code done, live check pending |
| W07b  | [Blood Donation Photo Proof](web-phase-07b-blood-donation-proof.md) (website + admin + app) | [web-phase-07b](../web-tasks/web-phase-07b.md) | New backend Phase 09b ⏳ (ADR-013) | Blocked — new, proposed |
| W08   | [Admin Dashboard & Settings](web-phase-08-admin-dashboard-and-settings.md)                | [web-phase-08](../web-tasks/web-phase-08.md) | Phase 10 ✅ (+ V2 Phase 19 for V2 parts) | Draft — review spec           |
| W09   | [Medical Aid, Camps & Hospitals](web-phase-09-medical-aid-and-camps.md)                   | [web-phase-09](../web-tasks/web-phase-09.md) | New backend phase + ADR ⏳ | Draft — blocked               |
| W10   | [Production Readiness](web-phase-10-production-readiness.md)                              | [web-phase-10](../web-tasks/web-phase-10.md) | All of the above + Phase 22 | Draft                         |
| W11   | [Service Coverage & Driver Verification (V2)](web-phase-11-coverage-and-driver-verification.md) | [web-phase-11](../web-tasks/web-phase-11.md) | V2 Phases 12, 13, 19.1 ⏳ | Blocked — new; do before V2 W05 |

### Current Status (2026-12-17)

- **W02:** code done; the five admin live checks in W2.9 (topbar data, users list, suspend, reactivate, non-admin blocked) are still to be run with an admin login.
- **W03:** W3.1 dropped (W-ADR-002). W3.2 done. W3.3–W3.6 code done on real data (Rider Approvals list + review page, documents verify/reject, approve/reject, Riders list + profile with dispatch checks, suspend/reactivate, live sidebar badge); browser checks pending. Staging has no uploaded rider documents and no pending applications yet, so document review needs a test application from the mobile app.
- **W07:** taken before W04–W06 at the owner's request (Razorpay not set up yet). Spec finalised against backend Phase 9. Public Request Blood / Become Donor / Contact forms, profile donor card, admin Blood Requests (status + emergency alert), Donors, Donor Applications (verification queue), Donor Matching, new Enquiries page and live sidebar badges are on real data; mock files removed. Request Blood rebuilt with shadcn Field components, centred, without "Needed by" and the Voice Support card. Guests can request blood without signing in (W07 spec §4.8). Typecheck, lint, 60 tests and build pass; live submissions and admin pages still to be checked (see `web-tasks/web-phase-07.md` "Done So Far").
- **W07b (new, 2026-12-17):** a blood request may be closed (Fulfilled) only after a donation photo is uploaded (website or app) and verified by an admin. Nothing exists yet: no table, bucket, RPC or UI. Backend plan: `specs/phase-09b-blood-donation-proof.md` + `docs/decisions/013-blood-donation-proof.md` (open questions for the NGO/Abu).
- **Ambulance V2:** design merged from `main`; backend Phases 11–22 all pending. W05 and W11 wait for them. Next web work that is not blocked: finish W02/W03/W07 live checks, then W04 (Razorpay demo mode) and W06.
- **W08:** backend Phase 10 is merged; re-check the spec against the final backend contracts before marking it Ready.
- **Shared admin building blocks** (reuse in later phases): `AdminPagination` (shadcn Pagination), `AdminBreadcrumbs` (shadcn Breadcrumb, built from the sidebar), `AdminSearch` (URL `?q=` search on shadcn InputGroup), `AdminFilterTabs` + `AdminListToolbar`, `AdminEmptyState`, `ReasonDialog` (confirm + reason + server action).
- **UI components:** install from shadcn/ui with the CLI when a component exists there (`AGENTS.md` convention 8). Forms use the shadcn **Field** family (the registry `form` item is empty). Newly generated files import `cn` from the `cn` package (shadcn's own, already a `packages/ui` dependency): keep it as generated.
- **Volunteers (backend B04/B10, connected 2026-12-31):** `/become-volunteer` sends to `public-volunteer-application`; admin Volunteers reads `volunteer_applications` and uses `admin_review_volunteer_application` (final) and `admin_update_volunteer_notes`. Certificates are not offered: the backend has no issuing or email yet.
- **Company CSR requests (backend B05/B10, connected 2026-12-31):** the `/csr` form sends to `public-csr-request`; admin CSR Requests reads `csr_requests` and uses `admin_update_csr_request` and `admin_record_csr_payment` (offline bank transfer only; received and declined are final). CSR projects, events and annual reports had no backend; their admin pages were removed on 2026-12-31.
- **Not part of any phase yet:** Donate page redesign waits for Razorpay in W04.

## How to Run One Phase

1. Make sure the phase's prerequisites are complete (W11 comes before the V2 W05) (all boxes ticked in its `web-tasks/` file).
2. Read `AGENTS.md`, `apps/web/AGENTS.md`, `web-specs/decisions/W-001-web-supabase-integration.md`, the phase spec, and the backend docs it lists. For Next.js code, read the guide in `apps/web/node_modules/next/dist/docs/` first.
3. Do the tasks in `web-tasks/web-phase-XX.md` **one at a time**, in order.
4. After each task run its verification commands (`pnpm --filter web typecheck`, `lint`, `test`, `build`, plus the browser check). Tick `[ ]` → `[x]` only when they pass.
5. If you find a backend gap or a spec mistake, write it in the spec's **Backend Gaps** section (or a new `web-specs/decisions/W-00X-*.md`) and tell Abu. Never edit `supabase/**` from a web phase.
6. Finish with the phase's Completion Report.

## Known Repository Notes

- `docs/decisions/006` now exists (retrospective, merged from `main` on 2026-12-17).
- Admin modules for medical aid, camps, hospital directory and donor applications exist in the UI but have **no backend** yet (W09).
- Staging data is backend test data (e.g. "Phase6 Rider 1", "Phase4 Admin"); it shows up in the admin Users and Riders lists.
