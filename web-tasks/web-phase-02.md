# Web Phase 2 Tasks — Auth, Profiles & Admin Access

> **Specification Reference:** `web-specs/web-phase-02-auth-and-profiles.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `specs/phase-03-auth-and-profiles.md`, `docs/api-contracts.md`, `docs/decisions/004`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** `AGENTS.md`, `apps/web/AGENTS.md`, W-ADR-001, the W02 spec, backend Phase 3 spec, and `apps/web/node_modules/next/dist/docs/01-app/02-guides/authentication.md`.
2. **Prerequisite:** `web-tasks/web-phase-01.md` is 100% complete. Get a staging admin account and a staging test phone/OTP from Abu.
3. **Execute Sequentially:** Tasks `W2.1` → `W2.9`.
4. **Verify Every Task**, then tick it in the Progress Tracker.
5. **Final Report:** fill in the Completion Report after `W2.9`.

---

## Progress Tracker

- [x] **Task W2.1:** Auth helpers — `getSessionContext()`, `requireUser()`, `requireAdmin()`, safe `next` redirect (`apps/web/lib/auth/*`) + unit tests
- [x] **Task W2.2:** Public sign-in (email + phone OTP) with Server Actions in `components/login/login-form.tsx`
- [x] **Task W2.3:** Public sign-up (identity + consent steps real; donor steps behind a flag) in `components/signup/*`
- [x] **Task W2.4:** Account menu sign-out + delete `lib/demo-auth.ts`
- [x] **Task W2.5:** Real `/profile` (session context, safe edits, avatar upload)
- [x] **Task W2.6:** Admin login + server-side admin gate in `app/(admin)/layout.tsx` + optimistic `proxy.ts` redirect
- [x] **Task W2.7:** Admin topbar/profile on real session data
- [x] **Task W2.8:** Admin Users page on real data + `admin_update_account_status`
- [ ] **Task W2.9:** Full verification, security checks, boundary audit & Completion Report

---

## Detailed Task Breakdown

### Task W2.1 — Auth Helpers

- **Spec Reference:** §4.1, §4.4, §6
- **Dependencies:** W01
- **Expected Files Affected:** `apps/web/lib/auth/session.ts`, `apps/web/lib/auth/require-admin.ts`, `apps/web/lib/auth/safe-redirect.ts`, tests in `apps/web/lib/auth/__tests__/` (all new)
- **Implementation Requirements:**
  1. `getSessionContext()` calls `rpc('get_my_session_context')` and validates with `sessionContextSchema`.
  2. `requireAdmin()` uses server `getUser()` + `profiles` (`role = 'admin'`, `account_status = 'active'`); redirects otherwise.
  3. `safeRedirectPath(next)` accepts only relative paths starting with a single `/`.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web test`

### Task W2.2 — Public Sign-In

- **Spec Reference:** §4.1
- **Dependencies:** W2.1
- **Expected Files Affected:** `components/login/login-form.tsx`, **(new)** `app/(public)/login/actions.ts`
- **Implementation Requirements:** email/password and phone OTP tabs with shared schemas; suspended accounts signed out with reason; generic wrong-credentials message.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint`; browser: sign in both ways on staging.

### Task W2.3 — Public Sign-Up

- **Spec Reference:** §4.2
- **Dependencies:** W2.2
- **Expected Files Affected:** `components/signup/signup-form.tsx`, `signup-stepper.tsx`, **(new)** `app/(public)/signup/actions.ts`
- **Implementation Requirements:** email sign-up and phone OTP sign-up; `full_name` saved; donor steps hidden behind a flag; nothing stored in `user_metadata` except `full_name`.
- **Verification Commands:** browser: new account → `profiles` row has the name.

### Task W2.4 — Sign-Out & Remove Demo Auth

- **Spec Reference:** §3.1 rows 3, §8 item 6
- **Dependencies:** W2.2
- **Expected Files Affected:** `components/account/account-menu.tsx`, delete `lib/demo-auth.ts`
- **Verification Commands:** `grep -r "demo-auth" apps/web --include=*.ts --include=*.tsx` → no results; `pnpm --filter web build`

### Task W2.5 — Real Profile

- **Spec Reference:** §4.3
- **Dependencies:** W2.1
- **Expected Files Affected:** `app/(public)/profile/page.tsx`, `components/profile/profile-form.tsx`, `profile-hero.tsx`, `components/account/*`, **(new)** `app/(public)/profile/actions.ts`
- **Implementation Requirements:** session context load, `profileUpdateSchema` edits, avatar upload with `AVATAR_UPLOAD` limits; donation/donor cards left as-is for W04/W07.
- **Verification Commands:** browser: edits persist after reload; oversized avatar rejected.

### Task W2.6 — Admin Login & Gate

- **Spec Reference:** §4.4
- **Dependencies:** W2.1
- **Expected Files Affected:** `app/(admin)/layout.tsx`, `components/admin/auth/admin-login-form.tsx`, **(new)** `app/(admin-auth)/admin/login/actions.ts`, `apps/web/proxy.ts`
- **Verification Commands:** browser: normal user → `/admin` redirected; admin → allowed; direct call to an admin Server Action as a normal user fails.

### Task W2.7 — Admin Topbar & Profile

- **Spec Reference:** §3.1 row 7
- **Dependencies:** W2.6
- **Expected Files Affected:** `components/admin/admin-topbar.tsx`, `app/(admin)/admin/profile/page.tsx`, `components/admin/profile/*`
- **Verification Commands:** `pnpm --filter web typecheck`; browser check.

### Task W2.8 — Admin Users

- **Spec Reference:** §4.5
- **Dependencies:** W2.6
- **Expected Files Affected:** `app/(admin)/admin/users/page.tsx`, `components/admin/users/*`, **(new)** `app/(admin)/admin/users/actions.ts`; delete or shrink `lib/admin-users-content.ts`
- **Implementation Requirements:** server search + pagination; suspend/deactivate/reactivate via RPC with required reason; own row disabled.
- **Verification Commands:** browser: suspend a test user → that user is signed out on next request; reactivate works.

### Task W2.9 — Verification & Report

- **Spec Reference:** §8
- **Dependencies:** W2.1–W2.8
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`; `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 2 Completion Report — Auth, Profiles & Admin Access

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 9 / 9
- **Web-Only Boundary Check:** CLEAN

## 2. Files Created / Modified / Deleted

- …

## 3. Verification Results

| Check                    | Command / Method                   | Result    | Summary |
| :----------------------- | :--------------------------------- | :-------- | :------ |
| Typecheck / Lint         | `pnpm --filter web typecheck/lint` | PASS/FAIL |         |
| Unit tests               | `pnpm --filter web test`           | PASS/FAIL |         |
| Build                    | `pnpm --filter web build`          | PASS/FAIL |         |
| Email + OTP sign-in      | Browser (staging)                  | PASS/FAIL |         |
| Admin gate               | Browser + direct action call       | PASS/FAIL |         |
| Users suspend/reactivate | Browser (staging)                  | PASS/FAIL |         |
| Demo auth removed        | grep                               | PASS/FAIL |         |

## 4. Deviations, Decisions, or Backend Gaps

- …

## 5. Readiness for Web Phase 3

- Confirm auth, admin gate and `requireAdmin()` are ready for W03 (Rider Management).
```

---

# Web Phase 2 Completion Report — Auth, Profiles & Admin Access (filled 2026-12-14)

## 1. Execution Status

- **Overall Result:** CODE COMPLETE — live account checks pending (see §3)
- **Tasks Completed:** 8 / 9 (W2.9 stays open until the live checks below pass)
- **Web-Only Boundary Check:** CLEAN (`apps/web`, `web-specs`, `web-tasks` only)

## 2. Files Created / Modified / Deleted

- New: `lib/auth/{session,require-admin,admin-check,admin-identity,safe-redirect,auth-errors,actions}.ts`, `lib/auth/__tests__/*`
- New: `lib/profile/{actions,avatar,save-avatar}.ts`, `lib/admin/{users,users-actions}.ts`
- New: `components/admin/users/{user-status-dialog.tsx,user-meta.ts}`
- Modified: login page + form, signup form, account menu, profile page + hero/form/donor status card, editable details card (async save), admin login page + form, `(admin)/layout.tsx` (server gate), admin topbar/sidebar, admin profile page + cards, admin Users page/table/panel/workspace, `lib/profile-content.ts`, `lib/supabase/proxy.ts`, `proxy.ts`
- Deleted: `lib/demo-auth.ts`, `lib/admin-users-content.ts`, `components/admin/users/user-status-button.tsx`

## 3. Verification Results

| Check                    | Command / Method                   | Result  | Summary                                                                        |
| :----------------------- | :--------------------------------- | :------ | :----------------------------------------------------------------------------- |
| Typecheck / Lint         | `pnpm --filter web typecheck/lint` | PASS    | 0 errors                                                                       |
| Unit tests               | `pnpm --filter web test`           | PASS    | 32 passed (incl. `checkAdmin`, `safeNextPath`)                                 |
| Build                    | `pnpm --filter web build`          | PASS    | Auth pages are dynamic; Proxy registered                                       |
| Signed-out redirects     | Browser                            | PASS    | `/profile` → `/login?next=/profile`; `/admin`, `/admin/users` → `/admin/login` |
| Sign-up validation       | Browser                            | PASS    | 2 steps + confirm; field errors shown                                          |
| Email + OTP sign-in      | Browser (staging)                  | PENDING | Needs a real test account; phone OTP needs an SMS provider on the project      |
| Admin gate (admin user)  | Browser + direct action call       | PENDING | Needs an account with `profiles.role = 'admin'`                                |
| Users suspend/reactivate | Browser (staging)                  | PENDING | Needs the admin account and a test user                                        |
| Demo auth removed        | grep                               | PASS    | No imports of `demo-auth`                                                      |

## 4. Deviations, Decisions, or Backend Gaps

- **Sign-up is email-only (2026-12-14):** the old step 1 asked for email + password **and** an OTP-verified phone, which would create two separate Supabase users (account linking is out of scope, §3.2). Sign-up now asks for name, email and password; phone users sign up through the Mobile OTP tab on `/login` (a new number creates an account). Donor steps 2–3 and the donor card are behind `DONOR_STEPS_ENABLED = false` until W07.
- `/profile` shows empty donor data (no blood group, availability off, no donations) instead of the old sample donor, so a real user never sees another person's sample data. Donation history arrives in W04, donor data in W07.
- The admin "Coordination Desk" field was removed (no backend column). "Keep me signed in" on admin login has no effect (Supabase sessions are refreshed by the proxy). "Change Password" for admins stays a Super Admin task; "Sign Out Others" works (`signOut({ scope: "others" })`).
- Admin Users list shows account data only; bookings, payments and complaints per user come with W04–W06.
- Backend gaps (unchanged): staging admin account, SMS provider / test phone for OTP, Auth redirect URLs for `http://localhost:3000`.

## 5. Readiness for Web Phase 3

- `requireAdmin()`, the `(admin)` layout gate, `requireUser()` and the profile/avatar helpers are ready for W03 (Rider Management).
