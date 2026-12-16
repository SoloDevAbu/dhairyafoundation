# Phase 3 Tasks — Auth & Profile Management

> **Historical baseline · Phase 03.** Keep authentication and role enforcement. Extend application review in 13. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-03-auth-and-profiles.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/004-dual-auth-and-server-side-rbac.md`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## Progress Tracker

- [x] **Task 3.1:** Create Phase 3 Migration — Auth Update Sync, Protected Column Hardening, `get_my_session_context()`, and `admin_update_account_status()`
- [x] **Task 3.2:** Add Phase 3 Profile & Session Schemas/Types to `@workspace/shared` & Unit Tests
- [ ] **Task 3.3:** Regenerate `database.types.ts` via `pnpm db:types` after `pnpm supabase:reset`
- [x] **Task 3.4:** Add Phase 3 Integration Tests (`supabase/tests/integration/auth_profiles.test.ts`)
- [ ] **Task 3.5:** Run Full `pnpm backend:verify` and Boundary Audit

---

## Detailed Task Breakdown

### Task 3.1 — Migration: `phase03_auth_and_profiles`
- Generate migration via `pnpm exec supabase migration new phase03_auth_and_profiles`.
- Add `handle_auth_user_updated()` and `on_auth_user_updated` trigger on `auth.users`.
- Tighten `guard_profile_protected_columns()` to also guard `id`, `email`, `phone`.
- Implement `public.get_my_session_context()` and `public.admin_update_account_status(...)` with strict `REVOKE`/`GRANT` and `SET search_path = public, extensions, pg_temp`.
- **Verification:** `pnpm supabase:reset` succeeds cleanly.

### Task 3.2 — Shared Contracts & Unit Tests
- Create `packages/shared/src/schemas/profile.ts` and re-export from `schemas/index.ts`, `types/index.ts`, `index.ts`.
- Add unit tests in `packages/shared/src/__tests__/profile.test.ts`.
- **Verification:** `pnpm backend:typecheck` and `pnpm backend:test:unit` pass.

### Task 3.3 — Regenerate DB Types
- Run `pnpm db:types` and verify `get_my_session_context` and `admin_update_account_status` appear in `packages/shared/src/types/database.types.ts`.

### Task 3.4 — Integration Tests
- Create `supabase/tests/integration/auth_profiles.test.ts` covering:
  - Email + Password & Phone + OTP profile auto-provisioning.
  - `auth.users` email/phone update sync to `profiles`.
  - `get_my_session_context()` for user, rider, suspended user, and `anon` rejection.
  - Self-service `profiles` `PATCH` (safe vs protected columns, suspended user block).
  - `avatars` Storage bucket RLS isolation.
  - `admin_update_account_status()` RBAC, self-suspension guard, reason requirement, rider offline side effect, `audit_logs`, and idempotency.

### Task 3.5 — Full Backend Verification & Boundary Audit
- Run `pnpm backend:verify`.
- Run `git status` to confirm zero edits in `apps/web/**`, `apps/mobile/**`, or `packages/ui/**`.
