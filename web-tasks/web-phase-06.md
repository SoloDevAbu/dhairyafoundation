# Web Phase 6 Tasks — Fare Disputes, Feedback & Complaints (Admin)

> **Specification Reference:** `web-specs/web-phase-06-fare-disputes-feedback-complaints.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `specs/phase-08-fare-accountability-feedback-and-complaints.md`, `docs/api-contracts.md`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md`, `apps/web/AGENTS.md`, W-ADR-001, the W06 spec, backend Phase 8 spec.
2. **Prerequisite:** `web-tasks/web-phase-05.md` is 100% complete.
3. **Execute Sequentially:** Tasks `W6.1` → `W6.5`.
4. **Verify Every Task**, then tick it.
5. **Final Report** after `W6.5`.

---

## Progress Tracker

> **Status 2026-12-27 — Fare Disputes (W6.2), Complaints (W6.3) and Ratings (W6.4) code written, signed-in check pending.** `/admin/fare-disputes`: Flagged / Under review / Resolved queues, every fare amount with the differences, fare change requests, fare events, and Start review / Resolve through `admin_resolve_fare_dispute` (the backend needs notes for both). `/admin/complaints`: status and category filters, detail drawer, and Start review / Resolve / Dismiss through `admin_update_complaint` with an owner. Both show open counts in the sidebar. Web typecheck, lint, 104 tests and build pass. Items stay open until an admin walks through both workflows on staging. Notes: loaders live in `lib/admin/`, next to the other admin loaders, instead of `lib/data/` (that folder does not exist); actions are there too. There is no stored "flagged at" time, so waiting disputes are sorted by trip completion, oldest first. Ratings: a "Ratings" tab on the rider page (average, count, spread, latest 10 comments) and the user's rating on a completed booking.

- [ ] **Task W6.1:** Data loaders + fare difference / allowed-action helpers with unit tests; sidebar entries with counts
- [ ] **Task W6.2:** `/admin/fare-disputes` queue, detail and resolve dialog (`admin_resolve_fare_dispute`)
- [ ] **Task W6.3:** `/admin/complaints` inbox, drawer and status dialog (`admin_update_complaint`)
- [ ] **Task W6.4:** Ratings on rider detail and booking detail (`ride_feedback`)
- [ ] **Task W6.5:** Full verification, boundary audit & Completion Report

---

## Detailed Task Breakdown

### Task W6.1 — Foundations

- **Spec Reference:** §4.1, §4.2, §3.1 row 1
- **Dependencies:** W05
- **Expected Files Affected:** **(new)** `apps/web/lib/data/disputes.ts`, `apps/web/lib/data/complaints.ts` (+ `__tests__`), `components/admin/admin-sidebar.tsx`
- **Verification Commands:** `pnpm --filter web test`

### Task W6.2 — Fare Disputes

- **Spec Reference:** §4.1
- **Dependencies:** W6.1
- **Expected Files Affected:** **(new)** `app/(admin)/admin/fare-disputes/page.tsx`, **(new)** `app/(admin)/admin/fare-disputes/actions.ts`, **(new)** `components/admin/fare-disputes/*`
- **Verification Commands:** browser (staging): flagged booking → under review → resolved with notes; resolved is read-only.

### Task W6.3 — Complaints

- **Spec Reference:** §4.2
- **Dependencies:** W6.1
- **Expected Files Affected:** **(new)** `app/(admin)/admin/complaints/page.tsx`, **(new)** `app/(admin)/admin/complaints/actions.ts`, **(new)** `components/admin/complaints/*`
- **Verification Commands:** browser: status workflow; notes required for resolved/dismissed.

### Task W6.4 — Ratings

- **Spec Reference:** §4.3
- **Dependencies:** W6.1
- **Expected Files Affected:** `components/admin/riders/rider-profile-tabs.tsx`, **(new)** `components/admin/riders/rider-ratings-tab.tsx`, W05 booking detail components
- **Verification Commands:** browser: ratings shown; empty state for riders without ratings.

### Task W6.5 — Verification & Report

- **Spec Reference:** §8
- **Dependencies:** W6.1–W6.4
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 6 Completion Report — Fare Disputes, Feedback & Complaints

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 5 / 5
- **Web-Only Boundary Check:** CLEAN

## 2. Files Created / Modified

- …

## 3. Verification Results

| Check                   | Command / Method          | Result    | Summary |
| :---------------------- | :------------------------ | :-------- | :------ |
| Typecheck / Lint / Test | `pnpm --filter web …`     | PASS/FAIL |         |
| Build                   | `pnpm --filter web build` | PASS/FAIL |         |
| Dispute workflow        | Browser (staging)         | PASS/FAIL |         |
| Complaint workflow      | Browser (staging)         | PASS/FAIL |         |
| Ratings                 | Browser (staging)         | PASS/FAIL |         |

## 4. Deviations, Decisions, or Backend Gaps

- …

## 5. Readiness for Web Phase 7

- W07 is blocked until backend Phase 9 is complete; confirm status with Abu.
```
