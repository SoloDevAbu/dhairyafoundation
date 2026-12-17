# Phase 3 Specification — Auth & Profile Management

> **Historical baseline · Phase 03.** Keep authentication and role enforcement. Extend application review in 13. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Status:** Approved (Revised per ADR-006)  
> **Scope:** Dual-auth profile synchronization, column-protection hardening, session context RPC, and audited admin account status management.  
> **References:** `docs/architecture.md` (§5.1), `docs/database-design.md` (§3.1, §3.2, §3.8), `docs/api-contracts.md` (§5 Phase 3), `docs/decisions/004-dual-auth-and-server-side-rbac.md`, `docs/decisions/006-commission-pricing-and-online-ride-payments.md`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**`, `apps/mobile/**`, OR `packages/ui/**`.**

---

## 1. Objectives

1. Keep `public.profiles` (`email`, `phone`) synchronized when `auth.users` is updated (including Supabase Auth identity linking), normalizing empty strings to `NULL` so `UNIQUE` constraints never collide.
2. Prevent direct client PostgREST updates to `id`, `email`, and `phone` (in addition to `role`, `account_status`, and `status_reason`).
3. Provide `public.get_my_session_context()` RPC returning `profile`, `account_status`, `role`, and optional `rider` summary (including per-ride commission dues and blocking status) in a single call for authenticated users (including suspended/deactivated users so clients can display status reasons).
4. Provide `public.admin_update_account_status(p_target_user_id, p_status, p_reason)` RPC for active admins to suspend, deactivate, or reactivate accounts, automatically taking linked riders offline (`is_online = false`) and recording immutable `audit_logs`.
5. Export corresponding Zod validation schemas and TypeScript contracts from `@workspace/shared` and verify all behaviors with automated unit and integration tests.

---

## 2. Database & RPC Contracts

### 2.1 `handle_auth_user_updated()` Trigger on `auth.users`

- Fires `AFTER UPDATE OF email, phone ON auth.users` when `NEW.email IS DISTINCT FROM OLD.email OR NEW.phone IS DISTINCT FROM OLD.phone`.
- Normalizes `NEW.email` (`NULLIF(lower(trim(NEW.email)), '')`) and `NEW.phone` (`CASE WHEN NULLIF(trim(NEW.phone), '') IS NULL THEN NULL WHEN left(trim(NEW.phone), 1) = '+' THEN trim(NEW.phone) ELSE '+' || trim(NEW.phone) END`).
- Sets `app.bypass_column_guard = 'on'` locally and updates `public.profiles`.

### 2.2 `guard_profile_protected_columns()`

- Rejects client `UPDATE`s modifying `id`, `email`, `phone`, `role`, `account_status`, or `status_reason` with SQLSTATE `42501` (`[FORBIDDEN]`) unless `app.bypass_column_guard = 'on'` or executed by `service_role` / superuser without JWT.
- Safe client-editable columns: `full_name`, `avatar_url`, `blood_alert_opt_in`.

### 2.3 `public.get_my_session_context()`

- **Security:** `STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp`.
- **Grants:** `authenticated`, `service_role` only (`PUBLIC` and `anon` revoked).
- **Errors:** `[AUTH_REQUIRED]` if `auth.uid() IS NULL`; `[NOT_FOUND]` if profile row is missing.
- **Payload:**
  ```json
  {
    "profile": {
      "id": "uuid",
      "full_name": "string",
      "email": "string | null",
      "phone": "string | null",
      "avatar_url": "string | null",
      "role": "user | admin",
      "account_status": "active | suspended | deactivated",
      "status_reason": "string | null",
      "blood_alert_opt_in": true,
      "created_at": "timestamptz",
      "updated_at": "timestamptz"
    },
    "account_status": "active | suspended | deactivated",
    "role": "user | admin",
    "rider": {
      "id": "uuid",
      "approval_status": "pending | approved | rejected | suspended",
      "is_online": false,
      "unpaid_cash_rides_count": 0,
      "commission_due_paise": 0,
      "online_earnings_payable_paise": 0,
      "is_dues_blocked": false,
      "last_commission_settled_at": "timestamptz | null",
      "vehicle_number": "string",
      "vehicle_type": "string"
    }
  }
  ```
  (`rider` is `null` if the user has no `public.riders` row.)

### 2.4 `public.admin_update_account_status(p_target_user_id uuid, p_status public.account_status, p_reason text DEFAULT NULL)`

- **Security:** `SECURITY DEFINER SET search_path = public, extensions, pg_temp`.
- **Grants:** `authenticated`, `service_role` only (`PUBLIC` and `anon` revoked).
- **Authorization & Validation:**
  - `[AUTH_REQUIRED]` if `auth.uid() IS NULL` and not `service_role`.
  - `[FORBIDDEN]` if caller is not `service_role` and `NOT public.auth_is_admin()`.
  - `[VALIDATION_ERROR]` if `p_target_user_id IS NULL` or `p_status IS NULL`.
  - `[VALIDATION_ERROR]` if `p_target_user_id = auth.uid()` and `p_status <> 'active'` (prevents admin self-lockout).
  - `[VALIDATION_ERROR]` if `p_status IN ('suspended', 'deactivated')` and `p_reason` is empty/whitespace.
  - `[NOT_FOUND]` if target `public.profiles` row does not exist (`FOR UPDATE`).
- **Behavior:**
  - Idempotent when `account_status` and `status_reason` match the requested state (returns `updated: false` without duplicate `audit_logs`).
  - Sets `app.bypass_column_guard = 'on'` locally, updates `profiles.account_status` and `profiles.status_reason` (clears `status_reason` when `p_status = 'active'`).
  - When `p_status IN ('suspended', 'deactivated')`, forces `is_online = false` on any linked `public.riders` row.
  - Writes immutable `public.audit_logs` record (`action = 'account_status_updated'`, `entity_type = 'profile'`, `entity_id = p_target_user_id`).

---

## 3. `@workspace/shared` Contracts

- `packages/shared/src/schemas/profile.ts`:
  - `profileUpdateSchema`
  - `adminUpdateAccountStatusSchema`
  - `sessionContextSchema`, `sessionProfileSummarySchema`, `sessionRiderSummarySchema` (reflecting the commission dues fields above)
  - Exported inferred types (`ProfileUpdateInput`, `AdminUpdateAccountStatusInput`, `SessionContext`, `SessionProfileSummary`, `SessionRiderSummary`).
- `packages/shared/src/types/database.types.ts`: regenerated via `pnpm db:types`.
