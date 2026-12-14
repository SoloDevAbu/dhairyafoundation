# Web Phase 10 Specification — Production Readiness & Launch

> **Phase:** W10 of W10 (web track)  
> **Status:** Draft  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W01–W09 (or an agreed subset); `docs/environments.md`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-10.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)** + hosting configuration

---

## 1. Objective

Make the website and admin portal safe and ready for real users:

1. **No mock data left** in production: every `lib/*-content.ts` either holds static copy only or is deleted; modules without a backend are hidden.
2. **SEO** for all `(public)` pages (mandatory `seo` skill): metadata, canonical URLs, Open Graph, `sitemap`, `robots`, structured data (`NGO`/`Organization`, `WebPage`, `BreadcrumbList`, `Event` for camps if shipped).
3. **Accessibility:** keyboard use, focus states, labels, contrast in light and dark themes.
4. **Security review:** no secrets in the bundle, admin `noindex`, safe redirects, CSP that allows only Supabase, Razorpay and Turnstile origins (`apps/web/node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`).
5. **Hosting:** Cloudflare Pages/Workers deployment (`docs/architecture.md`), production env vars, and the production origin added to backend `ALLOWED_ORIGINS` and Supabase Auth redirect URLs (Abu).
6. **Performance:** Core Web Vitals check on key public pages.

---

## 2. Planned Checklist

| Area       | Check                                                                                         |
| :--------- | :-------------------------------------------------------------------------------------------- |
| Mocks      | `grep -r "content" apps/web/lib` reviewed; no fake numbers/people on live pages               |
| SEO        | Lighthouse SEO ≥ 95 on every public page; valid structured data (Rich Results test)           |
| A11y       | Lighthouse accessibility ≥ 95; manual keyboard pass on forms                                  |
| Security   | No `service_role`/secret strings in `.next`; CSP headers; admin pages `noindex`; `/dev/*` 404 |
| Env        | Production `NEXT_PUBLIC_*` values set in hosting; `apps/web/.env` never committed             |
| Razorpay   | Live mode only after real keys; demo mode never in production (`AGENTS.md` rule 10)           |
| Turnstile  | Real site key in production (not the test key)                                                |
| Monitoring | Error reporting decision (record in a new web ADR if a tool is added)                         |

---

## 3. Acceptance Criteria (draft)

1. All checks in §2 pass on the production build.
2. A full smoke test on production: sign in, donate (small real amount or Razorpay test in staging), rider application, admin gate.
3. Web Phase completion reports W01–W09 are filled in.

---

## 4. Backend Gaps (raise with Abu)

- Production Supabase project, secrets, `ALLOWED_ORIGINS`, Auth redirect URLs, Razorpay live keys.
