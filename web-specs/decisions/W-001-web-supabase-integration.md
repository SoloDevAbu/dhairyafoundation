# W-ADR-001: How the Web App Talks to Supabase

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Dhairya Foundation Engineering (web: Raj, backend: Abu)
- **Builds on:** `docs/decisions/001` (Supabase-only), `002` (PostgREST vs RPC vs Edge Functions), `004` (server-side RBAC), `005` (donations & blood alerts)

## Context

The Next.js web app (`apps/web`) already has a complete public website and admin portal UI, but every screen runs on mock data (`apps/web/lib/*-content.ts`) and a fake login (`apps/web/lib/demo-auth.ts`). The backend (Phases 1–8) is live on the hosted Supabase project. We need one fixed set of rules so every web phase (W1–W10) connects screens to the backend the same way, safely, without changing backend code.

## Decision

1. **Anon key only.** The web app uses `@supabase/ssr` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The service-role key, Razorpay secrets, Turnstile secret and FCM keys never appear in `apps/web`.
2. **Reads** use RLS-protected PostgREST queries (`supabase.from(...).select(...)`) or read RPCs, from Server Components where possible.
3. **Writes** go only through PostgreSQL RPCs (`supabase.rpc(...)`) or Edge Functions (`callEdgeFunction(...)`), following ADR-002. The only direct table write allowed is a user editing their own safe `profiles` columns (`full_name`, `avatar_url`, `blood_alert_opt_in`).
4. **Server-side admin gate.** Admin pages are protected in the server `(admin)` layout using `supabase.auth.getUser()` plus `profiles.role = 'admin'` and `account_status = 'active'` (ADR-004). `proxy.ts` may do optimistic redirects only; it is never the real check.
5. **One error path.** Edge Function results use the shared `ApiResponse<T>` envelope; RPC errors are parsed from the `[ERROR_CODE] message` convention; users only ever see messages from one `ErrorCode → message` map.
6. **Mocks are replaced phase by phase.** Each phase names the `lib/*-content.ts` file(s) it replaces. A mock file is deleted only when its last importer uses real data. Static marketing copy (about, legal, FAQ) stays as content files.
7. **No surprise libraries.** A new runtime library (maps, payment SDKs, data-fetching, state) is added only if the phase spec names it and explains why. Third-party scripts that need no package (Razorpay Checkout, Cloudflare Turnstile) are loaded with `next/script`.
8. **Web phases never edit backend.** Web phases change `apps/web/**` (and `packages/ui/**` only if a shared web component must change). They never edit `supabase/**`, `apps/mobile/**`, or the backend `docs/`, `specs/`, `tasks/`. Any backend gap is written in the phase spec's "Backend Gaps" section and handed to Abu.

## Consequences

- **Positive:** every screen follows the same pattern; security rules from the backend ADRs are kept on the web side; web and backend work stay separate and reviewable.
- **Trade-offs:** some web screens wait for backend phases (W7 waits for backend Phase 9, W8 for Phase 10, W9 for a new backend phase). Until then those screens keep their mock data.
- **Revisit trigger:** if the web needs server-only secrets (e.g. a server-side Razorpay call), that work must move to an Edge Function, not into Next.js.
