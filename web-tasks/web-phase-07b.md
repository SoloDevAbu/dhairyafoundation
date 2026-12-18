# Web Phase 7b Tasks — Blood Donation Photo Proof

> **Specification Reference:** `web-specs/web-phase-07b-blood-donation-proof.md`  
> **Status:** **Blocked — backend Phase 09b not built yet** (`tasks/phase-09b.md`)  
> **Strict Execution Boundary:** `apps/web/**` and `apps/mobile/**` blood screens only. **DO NOT TOUCH `supabase/**`.**

---

## Progress Tracker

- [ ] **Task W7b.0:** Confirm Phase 09b is deployed; copy exact RPC names, payloads and error codes into the spec
- [ ] **Task W7b.1:** App Blood tab and `blood-request/[id]` on real data (submit via `public-blood-request`, read own requests) — prerequisite
- [ ] **Task W7b.2:** Website profile "My blood requests" card with proof status
- [ ] **Task W7b.3:** Website upload dialog (requester + donor) with consent, size/type checks and storage upload
- [ ] **Task W7b.4:** Admin "Donation proof" panel: signed-URL thumbnails, verify / reject, admin upload
- [ ] **Task W7b.5:** Admin "Mark fulfilled" gate + list "Proof" column/filter
- [ ] **Task W7b.6:** App upload flow on `blood-request/[id]` (camera/gallery, compress, consent) + status on the Blood tab
- [ ] **Task W7b.7:** Guest proof path on `/request-blood` success screen (only if ADR-013 Q2 = yes)
- [ ] **Task W7b.8:** Full verification (web + mobile), privacy check & Completion Report

---

## Standard Verification (every task)

Web: `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check on staging.  
Mobile: `pnpm --filter mobile typecheck && pnpm --filter mobile lint` + check on an Android device against staging.
