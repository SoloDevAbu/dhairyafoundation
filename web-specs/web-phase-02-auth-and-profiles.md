# Web Phase 2 Specification — Auth, Profiles & Admin Access

> **Phase:** W02 of W11 (web track)  
> **Status:** Code done (2026-12-14), live account checks pending  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W01 complete; Backend Phase 3 (`specs/phase-03-auth-and-profiles.md`); `docs/decisions/004`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-02.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

> **Scope note (W-ADR-004, 2026-12-17):** the website profile covers account details, donor status and donation history. Ambulance bookings are not shown on the website — they live in the mobile app.

---

## 1. Objective

Replace the fake login with real Supabase Auth on the public website and the admin portal, and protect the admin portal on the server:

1. **Public sign-in / sign-up** with **Email + Password** and **Phone + OTP** (both supported by the backend, `docs/decisions/004`).
2. **Real `/profile` page**: the signed-in user's profile from `get_my_session_context()`, editable safe fields, and avatar upload to the `avatars` bucket.
3. **Admin login + server-side admin gate**: only an `active` account with `profiles.role = 'admin'` can open any `/admin/**` page.
4. **Admin Users page** on real data, with suspend / deactivate / reactivate through `admin_update_account_status`.
5. Delete `apps/web/lib/demo-auth.ts`.

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only; if a shared schema must change, raise it with Abu).
- Keep the existing page designs. Change data sources and behaviour, not the look.
- Sign-up must **not** ask for data the backend cannot store yet (see §4.2 and §9).

---

## 3. Scope

### 3.1 In Scope

| #   | Area                 | Page / file                                                                                             | Backend used                                                                                      | Mock replaced                     |
| :-- | :------------------- | :------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------ | :-------------------------------- |
| 1   | Public sign-in       | `app/(public)/login/page.tsx`, `components/login/login-form.tsx`                                        | `supabase.auth.signInWithPassword`, `signInWithOtp({ phone })`, `verifyOtp`                       | `lib/demo-auth.ts`                |
| 2   | Public sign-up       | `app/(public)/signup/page.tsx`, `components/signup/signup-form.tsx`, `signup-stepper.tsx`               | `supabase.auth.signUp` (email) / `signInWithOtp` (phone); `handle_new_user()` creates the profile | —                                 |
| 3   | Sign-out & menu      | `components/account/account-menu.tsx`                                                                   | `supabase.auth.signOut()`                                                                         | demo session                      |
| 4   | Profile              | `app/(public)/profile/page.tsx`, `components/profile/*`, `components/account/*`                         | `get_my_session_context()`, `profiles` update (safe cols), `avatars` bucket                       | `lib/profile-content.ts` (partly) |
| 5   | Admin login          | `app/(admin-auth)/admin/login/page.tsx`, `components/admin/auth/admin-login-form.tsx`                   | `signInWithPassword`, then role check                                                             | demo admin                        |
| 6   | Admin gate           | `app/(admin)/layout.tsx` (remove the `TODO(auth)`)                                                      | server `getUser()` + `profiles` (`role`, `account_status`)                                        | —                                 |
| 7   | Admin topbar/profile | `components/admin/admin-topbar.tsx`, `app/(admin)/admin/profile/page.tsx`, `components/admin/profile/*` | session context                                                                                   | admin mock name/avatar            |
| 8   | Admin Users          | `app/(admin)/admin/users/page.tsx`, `components/admin/users/*`                                          | `profiles` (admin `SELECT`), `admin_update_account_status`                                        | `lib/admin-users-content.ts`      |
| 9   | Route optimism       | `apps/web/proxy.ts`                                                                                     | session cookie                                                                                    | —                                 |

### 3.2 Explicit Out of Scope

- Rider applications and rider data on Users rows beyond the `rider` summary → **W03**.
- Donation history card on `/profile` (`components/profile/donation-history-card.tsx`) → **W04** (keep mock, label unchanged).
- Donor status card (`components/profile/donor-status-card.tsx`), blood group, donor eligibility → **W07** (needs backend Phase 9 `blood_donors` flow).
- Account linking (email + phone on one account) beyond what Supabase Auth does by default.
- Password reset email templates (configured in Supabase dashboard by Abu).

---

## 4. Detailed Requirements

### 4.1 Public Sign-In (`/login`)

- Two tabs: **Email** and **Phone (OTP)**. Validate with `emailLoginSchema`, `otpRequestSchema`, `otpVerifySchema` from `@workspace/shared` (`schemas/auth.ts`; `OTP_LENGTH = 6`, `OTP_RESEND_SECONDS = 30`).
- Phone numbers normalized to E.164 (`+91…`) before calling Supabase.
- Sign-in runs in a **Server Action** using the W1 server client, so the session cookie is set on the server.
- After sign-in, call `get_my_session_context()`:
  - `account_status !== 'active'` → sign out and show the `status_reason` with the `ACCOUNT_SUSPENDED` message.
  - Otherwise redirect to `?next=` (only same-site relative paths) or `/profile`.
- Errors: Supabase auth errors become friendly text; never reveal whether an email exists.

- **Forgot password (2026-12-29):** `/forgot-password` emails a 6-digit code (`resetPasswordForEmail`), then checks it (`verifyOtp`, type `recovery`) and saves the new password (`updateUser`). It never says whether the email has an account. The admin sign-in page has no forgot password link.

### 4.2 Public Sign-Up (`/signup`)

> **Decision (2026-12-14, Raj):** sign-up is **email + password only**. Asking for an OTP-verified phone in the same form would create a second Supabase user (account linking is out of scope, §3.2). Phone users sign up through the **Mobile OTP** tab on `/login` (a new number creates an account). See the W02 Completion Report.

- The current form is a 4-step donor sign-up (identity, blood & city, eligibility, consent). The backend `profiles` table stores only `full_name`, `email`, `phone`, `avatar_url`, `blood_alert_opt_in`.
- W02 keeps **step 1 (identity) and step 4 (consent)** working for real:
  - Email sign-up: `auth.signUp({ email, password, options: { data: { full_name } } })`.
  - Phone sign-up: `signInWithOtp({ phone, options: { data: { full_name } } })` → OTP verify.
  - After the first session, update `profiles.full_name` (safe column) if the trigger did not fill it.
- Steps 2–3 (blood group, city, eligibility) are **hidden behind a feature flag** until W07 connects them to `blood_donors` (`docs/database-design.md` §3.7). Do not store them in `user_metadata` (ADR-004).
- `blood_alert_opt_in` defaults to `true` (backend default); show the consent text so the user knows.

### 4.3 Profile (`/profile`)

- Server Component loads `get_my_session_context()`; not signed in → redirect to `/login?next=/profile`.
- Editable: `full_name`, `blood_alert_opt_in`, avatar. Validate with `profileUpdateSchema` (`schemas/profile.ts`).
- Email / phone are **read-only** (protected columns; changing them is a separate auth flow, out of scope).
- Avatar upload: `AVATAR_UPLOAD` limits from `@workspace/shared` (`avatars` bucket, 2 MB, JPEG/PNG/WebP); path `{auth.uid()}/{uuid}.{ext}` (`docs/database-design.md` §5); then update `profiles.avatar_url`. Reuse `components/account/avatar-uploader.tsx` and `lib/avatar-image.ts`.
- If the user is a rider, show a small read-only rider summary (approval status). Full rider tools stay in the mobile app.

### 4.4 Admin Login & Server-Side Gate

- `/admin/login`: email + password only (admins are created by Abu / service role).
- `app/(admin)/layout.tsx` becomes an `async` Server Component:
  1. `const { data: { user } } = await supabase.auth.getUser()` → no user → `redirect('/admin/login')`.
  2. Read own `profiles` row (`role`, `account_status`, `full_name`, `avatar_url`).
  3. `role !== 'admin'` or `account_status !== 'active'` → `redirect('/admin/login?error=forbidden')` (do not reveal the admin area exists to normal users).
  4. Pass the admin's name/avatar to `AdminTopbar`.
- Every admin Server Action must repeat the check through a shared `requireAdmin()` helper (`apps/web/lib/auth/require-admin.ts`, new). Layout checks alone are not enough for actions.
- `proxy.ts`: optimistic redirect only (no session cookie on `/admin/**` → `/admin/login`). The layout check stays the source of truth.

### 4.5 Admin Users (`/admin/users`)

- List: `profiles` with `full_name`, `email`, `phone`, `role`, `account_status`, `created_at`, plus a "rider" badge when a `riders` row exists. Server-side search (name/email/phone) and pagination (`page_size` default 20, max 100, per `docs/api-contracts.md` §4).
- Actions in `components/admin/users/user-status-button.tsx`: Suspend / Deactivate / Reactivate → Server Action → `requireAdmin()` → `supabase.rpc('admin_update_account_status', { p_target_user_id, p_status, p_reason })`, validated with `adminUpdateAccountStatusSchema`. A reason is required for suspend / deactivate.
- Show the backend result; errors through `parseRpcError` + `getErrorMessage` (W01).
- An admin cannot change their own status (disable the button; backend also rejects).

---

## 5. Reuse

| Need             | Use                                                                                                                                        |
| :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| Clients, helpers | W01: `lib/supabase/*`, `lib/api/*`                                                                                                         |
| Validation       | `emailLoginSchema`, `otpRequestSchema`, `otpVerifySchema`, `profileUpdateSchema`, `adminUpdateAccountStatusSchema`, `sessionContextSchema` |
| Avatar           | `AVATAR_UPLOAD`, `components/account/avatar-uploader.tsx`, `lib/avatar-image.ts`                                                           |
| Admin table UI   | `components/admin/admin-table-card.tsx`, `tone-pill.tsx`, `format.ts`                                                                      |

---

## 6. Security

- Session cookies are `Secure` in production and `SameSite=Lax`. They are not HTTP-only, because the browser client needs them. Admin time limits and sign-out rules: `docs/decisions/016-login-sessions.md`.
- `next` redirect parameter accepts only relative paths starting with `/` (no open redirect).
- Admin role comes only from `profiles.role` read on the server, never from `user_metadata` or the client.
- Do not log emails, phones, OTPs or passwords.

---

## 7. Error & Edge Cases

| Case                                   | Expected behaviour                                       |
| :------------------------------------- | :------------------------------------------------------- |
| Wrong password / unknown email         | One generic "Email or password is incorrect" message     |
| OTP wrong or expired                   | Clear message; resend allowed after `OTP_RESEND_SECONDS` |
| Suspended / deactivated user signs in  | Signed out again, status reason shown                    |
| Normal user opens `/admin`             | Redirect to `/admin/login?error=forbidden`               |
| Admin suspended while signed in        | Next admin page load or action redirects out             |
| Avatar too big / wrong type            | Rejected before upload with the size/type message        |
| `get_my_session_context` → `NOT_FOUND` | Sign out and ask the user to contact the helpline        |

---

## 8. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. A new user can sign up and sign in with email + password, and with phone + OTP (staging test OTP from Abu).
3. `/profile` shows real data; name, alert opt-in and avatar changes persist after reload.
4. A normal user cannot open any `/admin/**` page (checked by URL and by calling an admin Server Action directly).
5. An admin can sign in, sees real Users, and can suspend and reactivate a test user; the suspended user is signed out on next request.
6. `apps/web/lib/demo-auth.ts` is deleted and nothing imports it.
7. Unit tests cover `requireAdmin()` (no user / non-admin / suspended admin / active admin) and the safe `next` redirect check.

---

## 9. Backend Gaps (raise with Abu)

- Donor-specific sign-up fields (blood group, city, eligibility) have no place in `profiles`; they belong to `blood_donors` (backend Phase 9). Confirm the plan with Abu before W07.
- Need a staging admin account and a staging test phone/OTP pair for testing.
- Confirm Supabase Auth redirect URLs include the web dev/staging origins.
