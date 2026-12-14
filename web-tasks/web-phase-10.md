# Web Phase 10 Tasks — Production Readiness & Launch

> **Specification Reference:** `web-specs/web-phase-10-production-readiness.md`  
> **Status:** Draft  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Before Starting

This is a **draft tracker**. When the blocker is cleared, expand each task with Spec Reference, Dependencies, Expected Files, Implementation Requirements and Verification Commands (same format as `web-tasks/web-phase-02.md`), and add the Completion Report template.

---

## Progress Tracker

- [ ] **Task W10.1:** Mock audit: remove or hide every screen still on mock data
- [ ] **Task W10.2:** SEO pass on all public pages (metadata, sitemap, robots, structured data)
- [ ] **Task W10.3:** Accessibility pass (keyboard, labels, contrast in light/dark)
- [ ] **Task W10.4:** Security pass (bundle secret scan, CSP, admin noindex, `/dev/*` 404, safe redirects)
- [ ] **Task W10.5:** Cloudflare deployment + production env vars; Abu adds production origin to `ALLOWED_ORIGINS` and Auth redirect URLs
- [ ] **Task W10.6:** Production smoke test and launch Completion Report

---

## Standard Verification (every task)

`pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build` + browser check of the touched pages on staging.
