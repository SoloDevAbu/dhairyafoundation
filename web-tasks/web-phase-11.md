# Web Phase 11 Tasks — Service Coverage & Driver Verification (V2, Admin)

> **Specification Reference:** `web-specs/web-phase-11-coverage-and-driver-verification.md`  
> **Status:** **Blocked — backend Phases 12, 13 and 19.1 not deployed yet**  
> **Architecture References:** W-ADR-001, W-ADR-002, W-ADR-003, `docs/admin-operations.md`, `docs/driver-registration-and-booking-flow.md`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Progress Tracker

> **Status 2026-12-27 — code written, signed-in check pending.** Pages use the V2 backend; web typecheck, lint, 76 tests and build pass. Items stay open until an admin walks through them on staging.

- [ ] **Task W11.1:** Confirm V2 coverage/review contracts on staging; fill spec §6 gaps with exact payloads
- [ ] **Task W11.2:** Service Cities page (list, create, activate/deactivate, affected-driver preview)
- [ ] **Task W11.3:** Facilities catalogue page
- [ ] **Task W11.4:** Extend Rider Approvals review with V2 evidence, per-item decisions and comparison-card preview
- [ ] **Task W11.5:** Extend Riders list/detail with city, ambulance, facilities, rate, requests toggle, eligibility reasons, suspension impact
- [ ] **Task W11.6:** Full verification, privacy/role audit & Completion Report

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging with the Phase 22 synthetic fixture (synthetic documents only).
