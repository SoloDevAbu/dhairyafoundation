# Web Phase 5 Tasks — Ambulance Operations Console (V2, Admin)

> **Specification Reference:** `web-specs/web-phase-05-ambulance-operations.md`  
> **Status:** **Blocked — backend Phases 15–19 (Ambulance V2) not deployed yet**  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `web-specs/decisions/W-003-ambulance-v2-web-plan.md`, `docs/admin-operations.md`, `docs/booking-state-machines.md`, `specs/phase-21-driver-mobile-and-admin-dashboard.md` §21.3  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md`, `apps/web/AGENTS.md`, W-ADR-001, W-ADR-003, the W05 spec, `docs/admin-operations.md`, `docs/booking-state-machines.md`, V2 sections of `docs/database-design.md` and `docs/api-contracts.md`.
2. **Prerequisite:** W11 complete; backend `tasks/phase-15.md` … `phase-19.md` all ticked and deployed on staging.
3. **Execute Sequentially:** Tasks `W5.1` → `W5.7`.
4. **Verify Every Task**, then tick it.
5. **Final Report** after `W5.7`.

> The old W5.4 (assign/reassign) and W5.6 (live riders) were dropped by W-ADR-003.

---

## Progress Tracker

> **Status 2026-12-27 — code written, signed-in check pending.** Pages use the V2 backend; web typecheck, lint, 104 tests and build pass. Added the same day: live updates on the request and booking pages (Realtime events only trigger a reload; 20 s polling stays as fallback, with a "paused" notice), date filters in India time, intake mode notice, every fare amount and fare change on the booking page, and "Ambulance Requests to Follow Up" on `/admin`. Filtering the bookings board by driver was added on 2027-01-02 (`?driver=`, on `bookings.assigned_rider_id`). Items stay open until an admin walks through them on staging.

- [ ] **Task W5.1:** Confirm V2 admin contracts on staging; update spec §3 and §8 with exact RPCs and payloads
- [ ] **Task W5.2:** Sidebar "Ambulance" group + data loaders + status/tab helpers (request and booking) with unit tests
- [ ] **Task W5.3:** `/admin/requests` monitor + request detail timeline, Realtime refetch
- [ ] **Task W5.4:** `/admin/bookings` board (Upcoming, Live, Flagged, Completed, Cancelled/no-show, Legacy)
- [ ] **Task W5.5:** `/admin/bookings/[id]` detail (timeline, fare/quote, schedule revisions, live tracking window)
- [ ] **Task W5.6:** Cancel and no-show dialogs (`ReasonDialog`) + "Requests needing follow-up" on `/admin`
- [ ] **Task W5.7:** Full verification, privacy/role audit & Completion Report

---

## Detailed Task Breakdown

### Task W5.1 — Contract Check

- **Dependencies:** backend Phase 19 deployed
- **Expected Files Affected:** `web-specs/web-phase-05-ambulance-operations.md`
- **Verification:** `pnpm db:types` output (from Abu) contains the V2 tables/RPCs used in spec §3.

### Task W5.2 — Foundations

- **Spec Reference:** §3 row 1, §4.1–4.2
- **Expected Files Affected:** `components/admin/admin-sidebar.tsx`, **(new)** `apps/web/lib/data/ambulance-requests.ts`, `apps/web/lib/data/bookings.ts` (+ `__tests__`)
- **Verification Commands:** `pnpm --filter web test`

### Task W5.3 — Requests Monitor

- **Spec Reference:** §4.1, §4.3
- **Expected Files Affected:** **(new)** `app/(admin)/admin/requests/page.tsx`, `app/(admin)/admin/requests/[id]/page.tsx`, `components/admin/requests/*`
- **Verification:** browser (staging): new request appears without reload; accept/reject counts update; coarse locations only.

### Task W5.4 — Bookings Board

- **Spec Reference:** §4.2
- **Expected Files Affected:** **(new)** `app/(admin)/admin/bookings/page.tsx`, `components/admin/bookings/*`
- **Verification:** browser: filters by date/city/driver/status; legacy rows read-only.

### Task W5.5 — Booking Detail

- **Spec Reference:** §4.3
- **Expected Files Affected:** **(new)** `app/(admin)/admin/bookings/[id]/page.tsx`, `components/admin/bookings/booking-*.tsx`
- **Verification:** timeline matches events; tracking only between `driver_en_route` and terminal state.

### Task W5.6 — Interventions

- **Spec Reference:** §4.4
- **Expected Files Affected:** **(new)** `app/(admin)/admin/bookings/actions.ts`, dialogs, `app/(admin)/admin/page.tsx`
- **Verification:** cancel with reason; no-show only after arrival + scheduled time; non-admin denied.

### Task W5.7 — Verification & Report

- **Spec Reference:** §7
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`
