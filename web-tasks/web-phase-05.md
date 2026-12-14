# Web Phase 5 Tasks — Ambulance Operations Console (Admin)

> **Specification Reference:** `web-specs/web-phase-05-ambulance-operations.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `specs/phase-06-ambulance-booking-and-dispatch.md`, `specs/phase-07-live-location-and-ride-lifecycle.md`, `docs/decisions/003`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md`, `apps/web/AGENTS.md`, W-ADR-001, the W05 spec, backend Phase 6–7 specs, `docs/database-design.md` §3.5 (state machine) and §6 (Realtime).
2. **Prerequisite:** `web-tasks/web-phase-04.md` is 100% complete. Decide (with Raj) whether the optional map is in scope; record it in spec §2.
3. **Execute Sequentially:** Tasks `W5.1` → `W5.7`.
4. **Verify Every Task**, then tick it.
5. **Final Report** after `W5.7`.

---

## Progress Tracker

- [ ] **Task W5.1:** Sidebar "Ambulance" group + booking data loaders + status/tab helpers with unit tests
- [ ] **Task W5.2:** `/admin/bookings` board with server data + Realtime subscription + `no_rider_available` alerts
- [ ] **Task W5.3:** `/admin/bookings/[id]` detail (fare, offers, events timeline, active tracking)
- [ ] **Task W5.4:** Assign / reassign dialog via `admin-assign-rider`
- [ ] **Task W5.5:** Cancel dialog via `cancel-booking`
- [ ] **Task W5.6:** `/admin/live-riders` (table; map only if approved) + "Bookings needing help" on `/admin`
- [ ] **Task W5.7:** Full verification, boundary audit & Completion Report

---

## Detailed Task Breakdown

### Task W5.1 — Foundations for Bookings

- **Spec Reference:** §3.1 row 1, §4.1
- **Dependencies:** W04
- **Expected Files Affected:** `components/admin/admin-sidebar.tsx`, **(new)** `apps/web/lib/data/bookings.ts` (+ `__tests__`)
- **Verification Commands:** `pnpm --filter web test`

### Task W5.2 — Bookings Board

- **Spec Reference:** §4.1
- **Dependencies:** W5.1
- **Expected Files Affected:** **(new)** `app/(admin)/admin/bookings/page.tsx`, **(new)** `components/admin/bookings/bookings-board.tsx`, `bookings-table.tsx`
- **Verification Commands:** browser (staging): new booking appears without reload; status changes live; Realtime unsubscribes on leave (no duplicate channels).

### Task W5.3 — Booking Detail

- **Spec Reference:** §4.2
- **Dependencies:** W5.1
- **Expected Files Affected:** **(new)** `app/(admin)/admin/bookings/[id]/page.tsx`, **(new)** `components/admin/bookings/booking-*.tsx`
- **Verification Commands:** browser: timeline matches `booking_events`; tracking shows only while active.

### Task W5.4 — Assign / Reassign

- **Spec Reference:** §4.3
- **Dependencies:** W5.3
- **Expected Files Affected:** **(new)** `components/admin/bookings/assign-rider-dialog.tsx`, **(new)** `app/(admin)/admin/bookings/actions.ts`
- **Verification Commands:** browser: assign to `no_rider_available`; reassign `accepted`; busy rider shows error.

### Task W5.5 — Cancel

- **Spec Reference:** §4.4
- **Dependencies:** W5.3
- **Expected Files Affected:** **(new)** `components/admin/bookings/cancel-booking-dialog.tsx`, `app/(admin)/admin/bookings/actions.ts`
- **Verification Commands:** browser: cancel active booking; button hidden on terminal states.

### Task W5.6 — Live Riders & Dashboard List

- **Spec Reference:** §4.5, §3.1 row 7
- **Dependencies:** W5.1
- **Expected Files Affected:** **(new)** `app/(admin)/admin/live-riders/page.tsx`, **(new)** `components/admin/live-riders/*`, `app/(admin)/admin/page.tsx`
- **Verification Commands:** browser: online riders listed with freshness; stale greyed.

### Task W5.7 — Verification & Report

- **Spec Reference:** §8
- **Dependencies:** W5.1–W5.6
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 5 Completion Report — Ambulance Operations Console

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 7 / 7
- **Web-Only Boundary Check:** CLEAN
- **Map library:** not added / added (`leaflet` + `react-leaflet`, approved on …)

## 2. Files Created / Modified

- …

## 3. Verification Results

| Check                   | Command / Method          | Result    | Summary |
| :---------------------- | :------------------------ | :-------- | :------ |
| Typecheck / Lint / Test | `pnpm --filter web …`     | PASS/FAIL |         |
| Build                   | `pnpm --filter web build` | PASS/FAIL |         |
| Realtime board          | Browser (staging)         | PASS/FAIL |         |
| Assign / reassign       | Browser (staging)         | PASS/FAIL |         |
| Cancel                  | Browser (staging)         | PASS/FAIL |         |
| Live riders             | Browser (staging)         | PASS/FAIL |         |

## 4. Deviations, Decisions, or Backend Gaps

- …

## 5. Readiness for Web Phase 6

- Confirm booking detail exists for W06 dispute/complaint links.
```
