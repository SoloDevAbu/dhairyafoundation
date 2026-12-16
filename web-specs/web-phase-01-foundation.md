# Web Phase 1 Specification — Web Foundation & Supabase Connection

> **Phase:** W01 of W11 (web track)  
> **Status:** Done (2026-12-14)  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** Backend Phase 1 (`specs/phase-01-backend-foundation.md`), `docs/architecture.md`, `docs/api-contracts.md`, `docs/environments.md`, `docs/decisions/001–005`, `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-01.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

---

## 1. Objective

Connect the Next.js web app (`apps/web`: public website + admin portal) to the hosted Supabase project in a safe, typed and reusable way, without changing what any page shows yet.

When Phase W1 is done, every later web phase (W2–W10) can replace mock data (`apps/web/lib/*-content.ts`) with real data by reusing one set of helpers:

- A typed Supabase **browser client** and **server client** (`@supabase/ssr`).
- A **session refresh proxy** (`proxy.ts`, the Next.js 16 name for middleware).
- One **Edge Function caller** that understands the standard `{ ok, data | error }` envelope.
- One **RPC error parser** for the `[ERROR_CODE] message` convention.
- One **error-code → user message** map.
- An **`Idempotency-Key`** helper and a **Cloudflare Turnstile** widget for public forms.
- A **dev-only health page** that proves the connection works.

---

## 2. Hard Boundaries & Preservation Rules

### 2.1 Allowed Write Scope

- `apps/web/**`: new helper files, `proxy.ts`, `package.json` dependencies.
- `web-specs/**` and `web-tasks/**`: this spec, its task checklist, and notes found during implementation.

### 2.2 Strictly Forbidden (Zero-Touch)

- `supabase/**`: no migrations, Edge Functions or config changes. If a backend gap is found, write it down in this spec (§9 "Backend gaps") and raise it with Abu.
- `apps/mobile/**`.
- Abu's `docs/`, `specs/`, `tasks/` folders.
- `packages/shared/**`: read and import only. Do not change shared contracts in W1.
- `packages/ui/**`: no changes needed in W1.

### 2.3 Preserve Existing Behaviour

- Every existing page (public and admin) must render **exactly as before**. W1 adds plumbing only.
- `apps/web/lib/demo-auth.ts` stays (real login is W2).
- The admin layout `apps/web/app/(admin)/layout.tsx` stays ungated (admin gate is W2).
- Do not add a second icon library, state library or data-fetching library (no React Query, SWR, Axios, etc.).

### 2.4 Security Rules

- The web app uses **only** the public anon key: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
- **Never** put `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secrets, Turnstile secret key or FCM keys in `apps/web` (not in code, not in `.env*`, not in logs).
- All writes in later phases go through RPCs or Edge Functions, never direct table `insert`/`update` from the browser (except the safe `profiles` columns allowed by RLS, W2). This follows `docs/decisions/002` and W-ADR-001 §3.
- Roles and approvals are always checked on the server (`docs/decisions/004`), never from `user_metadata` or client-side route checks.

---

## 3. Scope

### 3.1 In Scope

1. **Dependencies:** add `@supabase/supabase-js` and `@supabase/ssr` to `apps/web/package.json` (install with `pnpm --filter web add`), plus `vitest` as a devDependency (same major version already used by `packages/shared`) and a `"test": "vitest run"` script. No other new packages.
2. **Environment:** one local `apps/web/.env` file (git-ignored) and a typed env reader `apps/web/lib/env.ts`.
3. **Supabase clients:** `apps/web/lib/supabase/client.ts` (browser) and `apps/web/lib/supabase/server.ts` (Server Components, Server Actions, Route Handlers), both typed with `Database` from `@workspace/shared`.
4. **Session refresh:** `apps/web/lib/supabase/proxy.ts` (`updateSession` helper) + root `apps/web/proxy.ts`.
5. **API helpers:**
   - `apps/web/lib/api/edge-function.ts` — `callEdgeFunction()`
   - `apps/web/lib/api/rpc-error.ts` — `parseRpcError()`
   - `apps/web/lib/api/error-messages.ts` — `getErrorMessage()`
   - `apps/web/lib/api/idempotency.ts` — `createIdempotencyKey()`
6. **Turnstile widget:** `apps/web/components/turnstile-widget.tsx` (loads Cloudflare's script directly, no npm package).
7. **Dev-only health page:** `apps/web/app/dev/health/page.tsx` calling the `health` Edge Function.
8. **Unit tests:** `apps/web/lib/**/__tests__/*.test.ts` for the helpers above (see §4.10).

### 3.2 Explicit Out of Scope (Do NOT Implement in W1)

| Item                                                                        | Phase                                                |
| :-------------------------------------------------------------------------- | :--------------------------------------------------- |
| Real login / signup / OTP, delete `demo-auth.ts`, `/profile` with real data | W02 Auth & Profiles                                  |
| Server-side admin gate on `(admin)/layout.tsx`, admin login, Users page     | W02 Auth & Profiles                                  |
| Public rider application, Rider Approvals, Riders                           | W03 Rider Management                                 |
| Razorpay Checkout, donations, rider dues & settlements                      | W04 Payments & Donations                             |
| Bookings board, manual dispatch, live riders                                | W05 Ambulance Operations                             |
| Fare disputes, complaints, ratings                                          | W06 Fare Disputes, Feedback & Complaints             |
| Blood requests, donors, contact form                                        | W07 Blood & Enquiries (needs backend Phase 9)        |
| Dashboard stats, service settings, audit logs                               | W08 Admin Dashboard & Settings (needs backend Ph 10) |
| Medical aid, camps, hospital directory                                      | W09 Medical Aid & Camps (needs new backend)          |
| SEO / a11y audit, deploy, removing leftover mocks                           | W10 Production Readiness                             |
| Replacing **any** `lib/*-content.ts` mock                                   | W02+                                                 |

---

## 4. Detailed Functional & Technical Requirements

> **Before writing code:** read `apps/web/AGENTS.md` and the Next.js 16 docs in `apps/web/node_modules/next/dist/docs/`, especially `01-app/01-getting-started/16-proxy.md` and `01-app/02-guides/authentication.md`. In Next.js 16, **Middleware is renamed to Proxy**: the file is `proxy.ts` and the exported function is `proxy`.

### 4.1 Environment (`apps/web/.env`, `apps/web/lib/env.ts`)

> **Decision (2026-12-14, Raj):** the web app uses a single `apps/web/.env` file (git-ignored by the root `.gitignore` rule `.env*`). There is no `.env.example` or `.env.local`. The variables it needs are listed below; share real values with the team privately, never in git.

Variables in `apps/web/.env`:

```sh
# Hosted Supabase project (Project Settings -> API). Public values only.
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<project-anon-key>

# Cloudflare Turnstile site key (public). Test key that always passes:
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA

# NEVER add SUPABASE_SERVICE_ROLE_KEY or any secret to this app.
```

- The same file may also hold `SHADCNBLOCKS_API_KEY` (used only by the shadcn CLI, not by the app).
- `lib/env.ts` exports `publicEnv` with `supabaseUrl`, `supabaseAnonKey`, `turnstileSiteKey`.
- Read each variable with a **literal** `process.env.NEXT_PUBLIC_…` access (Next.js only inlines literal names into the browser bundle).
- If `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` is missing, throw a clear error: `Missing NEXT_PUBLIC_SUPABASE_URL. Add it to apps/web/.env.` Do not print the values.
- The admin origin (`http://localhost:3000` in dev) must be in the backend secret `ALLOWED_ORIGINS` so Edge Function CORS allows browser calls (`supabase/functions/_shared/cors.ts`). If it is missing, ask Abu to add it; do not change backend code.

### 4.2 Supabase Clients (`apps/web/lib/supabase/`)

| File        | Export                   | Used in                                           | Notes                                                                                                                                                                  |
| :---------- | :----------------------- | :------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.ts` | `createClient()`         | Client Components (`"use client"`)                | `createBrowserClient<Database>(url, anonKey)`; one instance per tab is fine                                                                                            |
| `server.ts` | `createClient()` (async) | Server Components, Server Actions, Route Handlers | `createServerClient<Database>` with `cookies()` from `next/headers`; `setAll` wrapped in `try/catch` (Server Components cannot set cookies; the proxy handles refresh) |
| `proxy.ts`  | `updateSession(request)` | root `proxy.ts` only                              | Creates a server client bound to request/response cookies and calls `supabase.auth.getUser()` to refresh the session; returns the `NextResponse`                       |

- `Database` type comes from `@workspace/shared` (`packages/shared/src/types/database.types.ts`, regenerated by Abu's `pnpm db:types`). Never hand-edit it.
- Add `import "server-only"` at the top of `server.ts` so it can never be bundled into client code (check the package is available; if not, use the Next.js built-in pattern from the docs).
- Authorization decisions (W2+) must use `supabase.auth.getUser()` on the server, never `getSession()` alone.

### 4.3 Session Refresh (`apps/web/proxy.ts`)

- Export `proxy(request)` that returns `await updateSession(request)`.
- `config.matcher` skips static files: `_next/static`, `_next/image`, `favicon.ico`, and image extensions (`svg|png|jpg|jpeg|gif|webp`).
- W1 does **no redirects**. The proxy only refreshes cookies. (Proxy is for optimistic checks only; the real admin check happens on the server in W2.)

### 4.4 Edge Function Caller (`apps/web/lib/api/edge-function.ts`)

```ts
callEdgeFunction<T>(
  name: string,
  options?: {
    method?: "GET" | "POST"          // default "POST"
    body?: unknown                   // JSON-serialised
    accessToken?: string             // user JWT; falls back to anon key
    idempotencyKey?: string          // sets Idempotency-Key
    turnstileToken?: string          // sets X-Turnstile-Token
    signal?: AbortSignal
  },
): Promise<ApiResponse<T>>
```

- URL: `${publicEnv.supabaseUrl}/functions/v1/${name}`.
- Headers: `apikey: <anon key>`, `Authorization: Bearer <accessToken ?? anon key>`, `Content-Type: application/json`, plus `Idempotency-Key` / `X-Turnstile-Token` when given. These are exactly the headers allowed by backend CORS (`Authorization, Content-Type, X-Client-Info, Apikey, X-Request-Id, Idempotency-Key, X-Turnstile-Token`).
- Returns the parsed envelope typed with `ApiResponse<T>` from `@workspace/shared` (`packages/shared/src/types/api.ts`). Never throws for a normal API error: the caller checks `result.ok`.
- If the network fails or the body is not a valid envelope, return a synthetic error envelope with code `EXTERNAL_PROVIDER_ERROR` (network) or `INTERNAL_ERROR` (bad body) and `request_id: ""`.

### 4.5 RPC Error Parser (`apps/web/lib/api/rpc-error.ts`)

- Backend RPCs raise `[ERROR_CODE] Human message` with SQLSTATE `P0001` (`docs/api-contracts.md` §2.3).
- `parseRpcError(error: PostgrestError | null)` returns `{ code: ErrorCode, message: string } | null`.
  - Matches `^\[([A-Z_]+)\]\s*(.*)$` and accepts the code only if it is in `ERROR_CODES` from `@workspace/shared`.
  - Anything else becomes `INTERNAL_ERROR` with a generic message. Never show raw Postgres text to users.

### 4.6 User Messages (`apps/web/lib/api/error-messages.ts`)

- `getErrorMessage(code: ErrorCode): string`, typed as `Record<ErrorCode, string>`, so TypeScript fails if a new backend code is added and the map is not updated.
- Short, polite English (the site is English only). Examples:
  - `RATE_LIMIT_EXCEEDED` → "Too many attempts. Please wait a minute and try again."
  - `TURNSTILE_FAILED` → "We could not verify you are human. Please refresh and try again."
  - `AUTH_REQUIRED` → "Please sign in to continue."
  - `INTERNAL_ERROR` / unknown → "Something went wrong. Please try again, or call our helpline."

### 4.7 Idempotency Key (`apps/web/lib/api/idempotency.ts`)

- `createIdempotencyKey()` returns `crypto.randomUUID()` (UUID v4, matches `docs/api-contracts.md` §1.2).
- Usage rule for W2+: create **one key per form submission attempt** and keep it when the user retries the same submission; make a new key only when the form data changes.

### 4.8 Turnstile Widget (`apps/web/components/turnstile-widget.tsx`)

- Client Component. Loads `https://challenges.cloudflare.com/turnstile/v0/api.js` once (via `next/script`), renders the widget with `publicEnv.turnstileSiteKey`.
- Props: `onToken(token: string)`, `onExpire()`, `onError()`, optional `className`.
- Follows the site theme (`theme: "auto"`) and is keyboard/screen-reader friendly (Cloudflare handles the challenge itself).
- Not used on any page in W1; first used in W3 (public rider application).

### 4.9 Dev-Only Health Page (`apps/web/app/dev/health/page.tsx`)

> **Update (2026-12-14, Raj):** this page was built and verified (healthy, staging, PostGIS 3.3.7, production 404), then **removed** at the developer's request. To re-check the backend connection, rebuild it from this section or call the `health` Edge Function directly. From W02 on, real login and data pages prove the connection.

- Server Component. In production builds (`process.env.NODE_ENV === "production"`) it calls `notFound()`.
- Calls `callEdgeFunction("health", { method: "GET" })` and shows:
  - `status`, `environment`, `database.connected`, `database.postgis_version`, `database.server_time_utc` from the success envelope, or
  - the error `code` + `getErrorMessage(code)` from the error envelope.
- `metadata.robots = { index: false, follow: false }`.
- Uses existing `@workspace/ui` components (e.g. `Card`, `Badge`) and Tabler icons only (`docs/icons.md`).

### 4.10 Unit Tests (`vitest`)

The web app has no test runner today. W1 adds `vitest` so every later phase can test its data helpers the same way `packages/shared` does.

| Test file                                  | Must cover                                                                                                                                                 |
| :----------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/api/__tests__/rpc-error.test.ts`      | Valid `[CODE] message` → code + message; unknown code → `INTERNAL_ERROR`; no prefix → `INTERNAL_ERROR`; `null` → `null`                                    |
| `lib/api/__tests__/error-messages.test.ts` | Every key of `ERROR_CODES` has a non-empty message                                                                                                         |
| `lib/api/__tests__/edge-function.test.ts`  | Mocked `fetch`: success envelope; API error envelope; network failure → `EXTERNAL_PROVIDER_ERROR`; non-JSON body → `INTERNAL_ERROR`; headers set correctly |
| `lib/api/__tests__/idempotency.test.ts`    | Returns a UUID v4; two calls differ                                                                                                                        |

- Tests run in Node (no browser, no network, no Supabase project needed).
- Keep a `vitest.config.ts` in `apps/web` only if the defaults do not resolve the `@/` path alias.

---

## 5. Reuse (do not rewrite)

| Need            | Use                                                                                             |
| :-------------- | :---------------------------------------------------------------------------------------------- |
| DB types        | `Database` from `@workspace/shared` (`packages/shared/src/types/database.types.ts`)             |
| Envelope types  | `ApiResponse`, `ApiSuccessResponse`, `ApiErrorResponse` from `packages/shared/src/types/api.ts` |
| Error codes     | `ERROR_CODES`, `ErrorCode` from `packages/shared/src/constants/error-codes.ts`                  |
| Health contract | `docs/api-contracts.md` §5 Phase 1, `supabase/functions/health/index.ts`                        |
| UI primitives   | `@workspace/ui` (shadcn/ui)                                                                     |
| Icons           | `@tabler/icons-react` only                                                                      |

---

## 6. Error Scenarios & Edge Cases

| Scenario                                       | Expected behaviour                                                                                   |
| :--------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| Env vars missing                               | Clear error naming the missing variable and pointing to `apps/web/.env`; no values printed           |
| Supabase project down / offline                | `callEdgeFunction` returns `EXTERNAL_PROVIDER_ERROR`; health page shows a friendly message, no crash |
| CORS blocked (origin not in `ALLOWED_ORIGINS`) | Shows as a network error; documented fix: ask Abu to add the origin to the backend secret            |
| Edge Function returns non-JSON                 | `INTERNAL_ERROR` envelope, no raw body shown                                                         |
| RPC error without `[CODE]` prefix              | `INTERNAL_ERROR` with generic message                                                                |
| Unknown error code from backend                | `INTERNAL_ERROR` message; TypeScript map stays complete                                              |
| `/dev/health` opened in production build       | 404                                                                                                  |
| Expired session cookie                         | Proxy refreshes it silently; no redirect in W1                                                       |

---

## 7. Dependencies on Other Phases

- **Needs:** Backend Phase 1 deployed on the hosted project (`health` Edge Function with `verify_jwt = false`). ✅ Done.
- **Unblocks:** every later web phase (W2–W10).

---

## 8. Acceptance Criteria (Definition of Done)

W1 is complete only when **all** of these pass:

1. `pnpm --filter web typecheck`, `pnpm --filter web lint`, `pnpm --filter web test` and `pnpm --filter web build` pass with no new warnings.
2. With `apps/web/.env` filled in, `pnpm --filter web dev` → `http://localhost:3000/dev/health` shows `healthy`, `connected: true` and a PostGIS version from the hosted project.
3. With the env file removed, the app fails with the clear "Missing NEXT_PUBLIC_SUPABASE_URL" message.
4. A production build (`next build` + `next start`) returns **404** for `/dev/health`.
5. Every existing public page (`/`, `/about`, `/donate`, `/request-blood`, `/become-donor`, `/camps`, `/contact`, `/login`, `/signup`, `/profile`, …) and admin page (`/admin`, `/admin/riders`, …) renders the same as before W1. Spot-check in the browser; no console errors.
6. `grep -ri "service_role" apps/web --include=*.ts --include=*.tsx` finds nothing, and the built `.next/static` bundle contains no secret key.
7. `apps/web/.env` is **not** committed (`git status`).
8. `git status` shows changes only in `apps/web/**`, `web-specs/**`, `web-tasks/**` and `pnpm-lock.yaml` (for the new packages).

---

## 9. Backend Gaps (raise with Abu, do not fix in web)

- None known for W1. If `ALLOWED_ORIGINS` on the hosted project does not include the web dev/staging origins, ask Abu to update the secret (`pnpm exec supabase secrets set --env-file supabase/.env`).
- Note: `docs/decisions/006` is referenced by backend docs but the file is missing in `docs/decisions/`.
