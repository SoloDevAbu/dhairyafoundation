# Web Phase 4 Tasks — Donations, Payments & Rider Dues

> **Specification Reference:** `web-specs/web-phase-04-payments-and-donations.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `specs/phase-05-payments-commissions-and-donations.md`, `docs/api-contracts.md`, `docs/decisions/005`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md` (rule 10: Razorpay demo mode on staging), `apps/web/AGENTS.md`, W-ADR-001, the W04 spec, backend Phase 5 spec.
2. **Prerequisite:** `web-tasks/web-phase-03.md` is 100% complete.
3. **Execute Sequentially:** Tasks `W4.1` → `W4.8`.
4. **Verify Every Task**, then tick it.
5. **Final Report** after `W4.8`.

---

## Progress Tracker

> **Status 2026-12-27 — code written, live checks pending.** W4.1–W4.7 are built; web typecheck, lint, 104 tests and build pass. The donate form (field errors, one order on a double submit, demo notice) and the receipt page (waiting, receipt, broken link) were checked in the browser with simulated backend answers, so no staging row was created. Items stay open until a real order is made on staging and an admin walks through Donations and Dues & Ledger. Notes: loaders and actions live in `lib/admin/` like the other admin code; the form is checked by `createDonationOrderSchema` in `lib/donation-form.ts`; the chosen cause is saved in `notes` because the order has no cause field; the receipt page does not promise an SMS or email because the backend sends none; exports mask the PAN. Real Razorpay test keys are still needed to open Checkout, and the 80G registration number is empty in the staging settings.

- [ ] **Task W4.1:** Money helpers (rupees ↔ paise, ₹ formatting) + 80G form rules + unit tests
- [ ] **Task W4.2:** `/donate` form on `createDonationOrderSchema` with presets from `public_service_settings`, Turnstile and `Idempotency-Key`
- [ ] **Task W4.3:** Razorpay Checkout loader + demo-mode handling
- [ ] **Task W4.4:** `/donate/receipt` page with polling `get_donation_receipt` + print styles
- [ ] **Task W4.5:** Profile donation history on real data
- [ ] **Task W4.6:** Admin Donations list, filters, export, PAN masking, Reconcile action
- [ ] **Task W4.7:** Rider "Dues & Ledger" tab + record manual settlement
- [ ] **Task W4.8:** Full verification, mock cleanup, boundary audit & Completion Report

---

## Detailed Task Breakdown

### Task W4.1 — Money & 80G Helpers

- **Spec Reference:** §4.1, §6
- **Dependencies:** W03
- **Expected Files Affected:** **(new)** `apps/web/lib/money.ts` (+ `__tests__`), reuse/extend `components/admin/format.ts`
- **Verification Commands:** `pnpm --filter web test`

### Task W4.2 — Donate Form

- **Spec Reference:** §4.1
- **Dependencies:** W4.1
- **Expected Files Affected:** `app/(public)/donate/page.tsx`, `components/donate/donation-form.tsx`, `donate-sidebar.tsx`, `lib/donate-content.ts`
- **Verification Commands:** browser (staging): anonymous + signed-in order created; 80G missing fields blocked; double-click → one order.

### Task W4.3 — Checkout

- **Spec Reference:** §4.2
- **Dependencies:** W4.2
- **Expected Files Affected:** **(new)** `components/donate/razorpay-checkout.ts`
- **Verification Commands:** browser: demo key → notice shown, no Checkout; real test key (when available) → Checkout opens.

### Task W4.4 — Receipt Page

- **Spec Reference:** §4.3
- **Dependencies:** W4.3
- **Expected Files Affected:** **(new)** `app/(public)/donate/receipt/page.tsx` (+ client poller component)
- **Verification Commands:** browser: waiting state, then receipt for a captured test donation; print preview OK.

### Task W4.5 — Profile History

- **Spec Reference:** §4.4
- **Dependencies:** W4.4
- **Expected Files Affected:** `components/profile/donation-history-card.tsx`, `lib/profile-content.ts`
- **Note (2026-12-29):** the owner had the "My Donations" card removed from `/profile`.
- **Verification Commands:** browser: signed-in donor sees own donations only.

### Task W4.6 — Admin Donations

- **Spec Reference:** §4.5
- **Dependencies:** W4.1
- **Expected Files Affected:** `app/(admin)/admin/donations/page.tsx`, `components/admin/finance/*`, **(new)** `app/(admin)/admin/donations/actions.ts`, `lib/admin-finance-content.ts`
- **Verification Commands:** browser: real rows, filters, CSV export, reconcile on a pending order.

### Task W4.7 — Rider Dues & Ledger

- **Spec Reference:** §4.6
- **Dependencies:** W4.1
- **Expected Files Affected:** `app/(admin)/admin/riders/[id]/page.tsx`, `components/admin/riders/rider-profile-tabs.tsx`, **(new)** `components/admin/riders/rider-dues-tab.tsx`, `app/(admin)/admin/riders/actions.ts`
- **Verification Commands:** browser: dues-blocked test rider → record settlement → unblocked; ledger row appears.

### Task W4.8 — Verification & Report

- **Spec Reference:** §8
- **Dependencies:** W4.1–W4.7
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 4 Completion Report — Donations, Payments & Rider Dues

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 8 / 8
- **Web-Only Boundary Check:** CLEAN

## 2. Files Created / Modified / Deleted

- …

## 3. Verification Results

| Check                     | Command / Method          | Result    | Summary |
| :------------------------ | :------------------------ | :-------- | :------ |
| Typecheck / Lint / Test   | `pnpm --filter web …`     | PASS/FAIL |         |
| Build                     | `pnpm --filter web build` | PASS/FAIL |         |
| Donation order (anon/80G) | Browser (staging)         | PASS/FAIL |         |
| Receipt waiting/captured  | Browser (staging)         | PASS/FAIL |         |
| Admin donations/reconcile | Browser (staging)         | PASS/FAIL |         |
| Rider settlement          | Browser (staging)         | PASS/FAIL |         |

## 4. Deviations, Decisions, or Backend Gaps

- …

## 5. Readiness for Web Phase 5

- Confirm finance pages are live and W05 (Ambulance Operations) can start.
```
