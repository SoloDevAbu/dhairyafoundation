# Web Phase 8 Tasks — Admin Dashboard, Settings & Audit Logs

> **Specification Reference:** `web-specs/web-phase-08-admin-dashboard-and-settings.md`  
> **Status:** Draft — blocked on backend Phase 10  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Before Starting

This is a **draft tracker**. When the blocker is cleared, expand each task with Spec Reference, Dependencies, Expected Files, Implementation Requirements and Verification Commands (same format as `web-tasks/web-phase-02.md`), and add the Completion Report template.

---

## Progress Tracker

> **Status 2026-12-27 — W8.2 only.** The dashboard reads `admin_get_dashboard_stats`; typecheck, lint, tests and build pass. Signed-in check pending; other tasks not started.

- [ ] **Task W8.1:** Confirm backend Phase 10 is deployed; update the W08 spec with exact payloads
- [ ] **Task W8.2:** Dashboard KPIs (no graphs: removed at the owner's request on 2026-12-27) from `admin_get_dashboard_stats` with date range
- [ ] **Task W8.3:** New Service Settings page + `admin_update_service_settings` (₹/% UI, paise/bps payload, effect warning; global per-km pricing labelled "Legacy") — _code done 2026-12-29; signed-in check on staging pending_
- [ ] **Task W8.3b:** V2 settings — intake mode, scheduling, expiry, reminders, rate limits (needs backend Phase 19; W-ADR-003) — _code done 2026-12-29; signed-in check on staging pending_
- [x] **Task W8.3c:** Settings page simplified at the owner's request (2026-12-31): only booking mode, request time, days ahead, trip gap, commission, unpaid trip limit, donation amounts, 80G number, PAN and donor alerts are shown. The other settings keep their saved values and are changed through the backend
- [ ] **Task W8.2b:** V2 city funnel and delivery-health KPIs on the dashboard (needs backend Phase 19.2) — _code done 2027-01-02 with `admin_get_v2_funnel_metrics` (this month per city, undelivered ambulance alerts); signed-in check on staging pending_
- [ ] **Task W8.4:** New Audit Logs page (paginated, filterable) — _code done 2026-12-29; signed-in check on staging pending_
- [ ] **Task W8.5:** Shared admin pagination/date-range/filter helpers applied to existing admin lists
- [ ] **Task W8.6:** Full verification, mock cleanup, boundary audit & Completion Report

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging.
