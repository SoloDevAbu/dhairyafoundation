# Web Phase 9 Tasks — Medical Aid, Camps & Hospital Directory

> **Specification Reference:** `web-specs/web-phase-09-medical-aid-and-camps.md`  
> **Status:** Draft — blocked: needs new backend ADR + phase  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Before Starting

This is a **draft tracker**. When the blocker is cleared, expand each task with Spec Reference, Dependencies, Expected Files, Implementation Requirements and Verification Commands (same format as `web-tasks/web-phase-02.md`), and add the Completion Report template.

---

## Progress Tracker

- [ ] **Task W9.1:** Get the NGO/Abu decision on v1 scope; if out of scope, hand over to W10 to hide the modules
- [ ] **Task W9.2:** Once the backend exists: public `/camps` on real data + `Event` structured data
- [ ] **Task W9.3:** Admin Camps & Events CRUD
- [x] **Task W9.4:** Public `/medical-help` application flow (local Supabase; Phase 09c draft)
- [x] **Task W9.5:** Admin Aid Applications + Aid Case workflow (local Supabase; Phase 09c draft)
- [ ] **Task W9.5b:** Follow-ups: the sidebar "pending" badge and the dashboard critical-aid list still come from mock data; the "Track Aid Application" box on `/medical-help` is not connected; there is no admin manual-entry form
- [ ] **Task W9.6:** Disbursements, Aid Reports and Hospital Directory on real data
- [ ] **Task W9.7:** Full verification, mock cleanup, boundary audit & Completion Report

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging.
