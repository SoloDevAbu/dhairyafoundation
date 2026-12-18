# Web Phase 3 Tasks — Rider (Driver) Management

> **Specification Reference:** `web-specs/web-phase-03-rider-management.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `specs/phase-04-rider-management.md`, `docs/api-contracts.md`, `docs/database-design.md` §3.2, §5  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md`, `apps/web/AGENTS.md`, W-ADR-001, the W03 spec, backend Phase 4 spec, and the `seo` skill (public page).
2. **Prerequisite:** `web-tasks/web-phase-02.md` is 100% complete (`requireAdmin()` exists).
3. **Execute Sequentially:** Tasks `W3.1` → `W3.7`.
4. **Verify Every Task**, then tick it.
5. **Final Report** after `W3.7`.

---

## Progress Tracker

- [x] **Task W3.1:** ~~New public page `/become-rider`~~ — **dropped** (W-ADR-002: riders apply in the mobile app only)
- [x] **Task W3.2:** Admin data loaders for rider applications, riders, documents (server-side, paginated) + unit tests for mappers
- [ ] **Task W3.3:** Rider Approvals queue + detail on real data — _code done; browser check with an admin login pending_
- [ ] **Task W3.4:** Document viewer with server-signed URLs + verify/reject via `admin_verify_rider_document` — _code done; needs uploaded documents on staging (none yet) to check_
- [ ] **Task W3.5:** Approve/reject application via `admin_review_rider_application` (no account linking, W-ADR-002) — _code done; browser check pending_
- [ ] **Task W3.6:** Riders list/detail, eligibility panel (`get_rider_eligibility_status`), suspend/reactivate (`admin_set_rider_status`), sidebar pending badge — _code done; browser check pending_
- [ ] **Task W3.7:** Full verification, mock cleanup, boundary audit & Completion Report

---

## Detailed Task Breakdown

### Task W3.1 — Public Rider Application (DROPPED)

- **Decision:** `web-specs/decisions/W-002-rider-applications-mobile-only.md`. Nothing to build.

- **Spec Reference:** §4.1
- **Dependencies:** W02
- **Expected Files Affected:** **(new)** `app/(public)/become-rider/page.tsx`, **(new)** `components/become-rider/rider-application-form.tsx`, `lib/site-content.ts` (nav)
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint`; browser: submit on staging → success screen; submit again → "already applied".

### Task W3.2 — Admin Data Loaders

- **Spec Reference:** §4.2, §4.3
- **Dependencies:** W02
- **Expected Files Affected:** **(new)** `apps/web/lib/admin/riders.ts`, `apps/web/lib/admin/rider-meta.ts` (+ `__tests__`) — same folder as the W02 users loader
- **Verification Commands:** `pnpm --filter web test`

### Task W3.3 — Rider Approvals Queue & Detail

- **Spec Reference:** §4.2
- **Dependencies:** W3.2
- **Expected Files Affected:** `app/(admin)/admin/rider-approvals/page.tsx`, `components/admin/rider-approvals/pending-queue.tsx`, `rider-approvals-workspace.tsx`, `approval-stepper.tsx`, `verification-checklist.tsx`
- **Verification Commands:** browser: queue matches staging `rider_applications` (pending).

### Task W3.4 — Documents

- **Spec Reference:** §4.2, §6
- **Dependencies:** W3.3
- **Expected Files Affected:** `components/admin/rider-approvals/document-viewer.tsx`, **(new)** `app/(admin)/admin/rider-approvals/actions.ts`
- **Verification Commands:** browser: open each document type; verify one, reject one with reason; statuses persist.

### Task W3.5 — Review Application

- **Spec Reference:** §4.2
- **Dependencies:** W3.4
- **Expected Files Affected:** `app/(admin)/admin/rider-approvals/actions.ts`, workspace components
- **Verification Commands:** browser: approve a mobile applicant; link + approve a public applicant; reject with reason.

### Task W3.6 — Riders List, Detail & Status

- **Spec Reference:** §4.3, §3.1 row 7
- **Dependencies:** W3.2
- **Expected Files Affected:** `app/(admin)/admin/riders/page.tsx`, `app/(admin)/admin/riders/[id]/page.tsx`, `components/admin/riders/*`, `components/admin/admin-sidebar.tsx`, **(new)** `app/(admin)/admin/riders/actions.ts`
- **Verification Commands:** browser: eligibility checks match the RPC result; suspend/reactivate works; badge count correct.

### Task W3.7 — Verification & Report

- **Spec Reference:** §8
- **Dependencies:** W3.1–W3.6
- **Implementation Requirements:** delete/shrink `lib/admin-rider-approvals-content.ts` and `lib/admin-riders-content.ts`.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 3 Completion Report — Rider (Driver) Management

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 7 / 7
- **Web-Only Boundary Check:** CLEAN

## 2. Files Created / Modified / Deleted

- …

## 3. Verification Results

| Check                       | Command / Method          | Result    | Summary |
| :-------------------------- | :------------------------ | :-------- | :------ |
| Typecheck / Lint / Test     | `pnpm --filter web …`     | PASS/FAIL |         |
| Build                       | `pnpm --filter web build` | PASS/FAIL |         |
| Public application          | Browser (staging)         | PASS/FAIL |         |
| Documents verify/reject     | Browser (staging)         | PASS/FAIL |         |
| Approve / reject / link     | Browser (staging)         | PASS/FAIL |         |
| Riders eligibility & status | Browser (staging)         | PASS/FAIL |         |
| SEO `/become-rider`         | Lighthouse                | PASS/FAIL | score   |

## 4. Deviations, Decisions, or Backend Gaps

- …

## 5. Readiness for Web Phase 4

- Confirm rider pages are ready for the W04 Dues & Ledger tab.
```
