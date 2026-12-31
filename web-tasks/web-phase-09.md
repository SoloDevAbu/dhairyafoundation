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
- [x] **Task W9.2:** Public `/camps` and the home page show published camps from the `camps` table, with `Event` structured data (2026-12-30)
- [x] **Task W9.3:** Admin Camps & Events add, edit, publish and delete on the `admin_*_camp` RPCs (2026-12-30; a run with an admin login is pending). Slot bookings are not shown: the backend is display only (B06)
- [x] **Task W9.4:** Public `/medical-help` application flow (local Supabase; Phase 09c draft)
- [x] **Task W9.5:** Admin Aid Applications + Aid Case workflow (local Supabase; Phase 09c draft)
- [x] **Task W9.5c:** Applicant status tracking on `/medical-help` and document re-upload at `/medical-help/upload-document` (2026-12-29; a full apply → reject → re-upload run on staging is pending)
- [ ] **Task W9.5b:** Follow-ups: the sidebar "pending" badge and the dashboard critical-aid list still come from mock data; there is no admin manual-entry form
- [x] **Task W9.6a:** Disbursements on real data: approved and paid cases from `medical_aid_applications` (2026-12-30)
- [x] **Task W9.6b:** Hospital Directory page removed (2026-12-30): it showed only sample data and has no backend. Build it again once a hospitals table exists
- [x] **Task W9.6:** Aid Reports on real data: yearly totals, paid by hospital, audit and donor CSV files. Fund usage, the CA-signed report and case studies were removed because no such data is recorded (2026-12-30)
- [ ] **Task W9.7:** Full verification, mock cleanup, boundary audit & Completion Report

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging.
