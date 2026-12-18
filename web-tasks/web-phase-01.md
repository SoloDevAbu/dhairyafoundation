# Web Phase 1 Tasks — Web Foundation & Supabase Connection

> **Specification Reference:** `web-specs/web-phase-01-foundation.md`  
> **Architecture References:** `web-specs/decisions/W-001-web-supabase-integration.md`, `docs/architecture.md`, `docs/api-contracts.md`, `docs/environments.md`, `docs/decisions/001–005`  
> **Strict Execution Boundary:** **WEB ONLY — DO NOT TOUCH `supabase/**`, `apps/mobile/**`, OR the backend `docs/`, `specs/`, `tasks/` folders.**

---

## Execution Protocol

1. **Read First:** Read `AGENTS.md`, `apps/web/AGENTS.md`, `web-specs/decisions/W-001-web-supabase-integration.md`, `web-specs/web-phase-01-foundation.md`, and the Next.js 16 guides `apps/web/node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md` and `01-app/02-guides/authentication.md`.
2. **Prerequisite:** Backend Phase 1 is live on the hosted project (`health` Edge Function deployed). Fill `apps/web/.env` (spec §4.1) before Task `W1.5`.
3. **Execute Sequentially:** Complete Tasks `W1.1` through `W1.8` in order.
4. **Verify Every Task:** Run the task's verification commands immediately and fix failures before continuing.
5. **Update Status Live:** Tick `[ ]` → `[x]` in the Progress Tracker only after a task's checks pass.
6. **Final Report:** After `W1.8`, fill in the **Web Phase 1 Completion Report** below.

---

## Progress Tracker

- [x] **Task W1.1:** Add dependencies (`@supabase/supabase-js`, `@supabase/ssr`, `vitest`), the env variables (`apps/web/.env`), and the typed env reader `apps/web/lib/env.ts`
- [x] **Task W1.2:** Add Supabase clients (`lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/proxy.ts`) and root `apps/web/proxy.ts`
- [x] **Task W1.3:** Add API helpers (`lib/api/edge-function.ts`, `lib/api/rpc-error.ts`, `lib/api/error-messages.ts`, `lib/api/idempotency.ts`)
- [x] **Task W1.4:** Add the Cloudflare Turnstile widget (`components/turnstile-widget.tsx`)
- [x] **Task W1.5:** Add the dev-only health page (`app/dev/health/page.tsx`) — verified, then removed (see report §4)
- [x] **Task W1.6:** Write unit tests for the API helpers
- [x] **Task W1.7:** Full verification and browser regression of existing pages
- [x] **Task W1.8:** Boundary audit and Web Phase 1 Completion Report

---

## Detailed Task Breakdown

### Task W1.1 — Dependencies, Env Template & Env Reader

- **Spec Reference:** §3.1 items 1–2, §4.1
- **Dependencies:** None
- **Expected Files Affected:** `apps/web/package.json`, `pnpm-lock.yaml`, `apps/web/.env` (local, git-ignored), `apps/web/lib/env.ts` (new)
- **Implementation Requirements:**
  1. `pnpm --filter web add @supabase/supabase-js @supabase/ssr` and `pnpm --filter web add -D vitest` (match the major version in `packages/shared/package.json`).
  2. Add `"test": "vitest run"` to `apps/web/package.json` scripts.
  3. Add the variables from spec §4.1 to `apps/web/.env` (public values only).
  4. Create `lib/env.ts` exporting `publicEnv` with literal `process.env.NEXT_PUBLIC_*` reads and the clear "Missing …" error.
- **Verification Commands:** `pnpm --filter web typecheck`

### Task W1.2 — Supabase Clients & Session Proxy

- **Spec Reference:** §4.2, §4.3
- **Dependencies:** W1.1
- **Expected Files Affected:** `apps/web/lib/supabase/client.ts`, `apps/web/lib/supabase/server.ts`, `apps/web/lib/supabase/proxy.ts`, `apps/web/proxy.ts` (all new)
- **Implementation Requirements:**
  1. Browser client: `createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey)`.
  2. Server client: `createServerClient<Database>` using `await cookies()`; `setAll` in `try/catch`; `import "server-only"`.
  3. `updateSession(request)` refreshes the session with `supabase.auth.getUser()` and returns the response with updated cookies.
  4. Root `proxy.ts` exports `proxy` + `config.matcher` skipping static assets. **No redirects.**
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint`

### Task W1.3 — API Helpers

- **Spec Reference:** §4.4–§4.7
- **Dependencies:** W1.1
- **Expected Files Affected:** `apps/web/lib/api/edge-function.ts`, `rpc-error.ts`, `error-messages.ts`, `idempotency.ts` (all new)
- **Implementation Requirements:**
  1. `callEdgeFunction<T>()` returns `ApiResponse<T>` (from `@workspace/shared`), sets the CORS-allowed headers, never throws for API errors, and returns synthetic `EXTERNAL_PROVIDER_ERROR` / `INTERNAL_ERROR` envelopes for network / bad-body failures.
  2. `parseRpcError()` parses `[CODE] message` and only accepts codes from `ERROR_CODES`.
  3. `getErrorMessage()` uses a `Record<ErrorCode, string>` map (compile error if a code is missing).
  4. `createIdempotencyKey()` returns `crypto.randomUUID()`.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint`

### Task W1.4 — Turnstile Widget

- **Spec Reference:** §4.8
- **Dependencies:** W1.1
- **Expected Files Affected:** `apps/web/components/turnstile-widget.tsx` (new)
- **Implementation Requirements:**
  1. Client Component; loads the Cloudflare script once with `next/script`; renders with `publicEnv.turnstileSiteKey` and `theme: "auto"`.
  2. Props `onToken`, `onExpire`, `onError`, `className`. Clean up the widget on unmount.
  3. Not mounted on any page yet.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint`

### Task W1.5 — Dev-Only Health Page

- **Spec Reference:** §4.9
- **Dependencies:** W1.2, W1.3
- **Expected Files Affected:** `apps/web/app/dev/health/page.tsx` (new)
- **Implementation Requirements:**
  1. `notFound()` when `NODE_ENV === "production"`; `robots: { index: false, follow: false }`.
  2. Calls `callEdgeFunction("health", { method: "GET" })`; renders the success fields or the friendly error from `getErrorMessage()`.
  3. Uses `@workspace/ui` components and Tabler icons only.
- **Verification Commands:** `pnpm --filter web dev`, open `http://localhost:3000/dev/health` → shows `healthy`, `connected: true`, PostGIS version.

### Task W1.6 — Unit Tests

- **Spec Reference:** §4.10
- **Dependencies:** W1.1, W1.3
- **Expected Files Affected:** `apps/web/lib/api/__tests__/*.test.ts` (new); `apps/web/vitest.config.ts` only if needed for the `@/` alias
- **Implementation Requirements:**
  1. Cover every row of the spec §4.10 table.
  2. No network calls: mock `fetch` with `vi.stubGlobal`; reset env between tests.
- **Verification Commands:** `pnpm --filter web test`

### Task W1.7 — Full Verification & Browser Regression

- **Spec Reference:** §8 items 1–6
- **Dependencies:** W1.1–W1.6
- **Implementation Requirements:**
  1. Run all four package checks.
  2. Build and start production: `/dev/health` returns 404.
  3. Open every existing public page and a sample of admin pages in the browser; they look and behave exactly as before, with no console errors.
  4. Confirm no `service_role` string in `apps/web` source and no secret in `.next/static`.
- **Verification Commands:** `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web test && pnpm --filter web build`

### Task W1.8 — Boundary Audit & Completion Report

- **Spec Reference:** §2, §8 items 7–8
- **Dependencies:** W1.7
- **Implementation Requirements:**
  1. `git status`: changes only in `apps/web/**`, `web-specs/**`, `web-tasks/**`, `pnpm-lock.yaml`; `apps/web/.env` not tracked.
  2. Record any backend gap in spec §9 and tell Abu.
  3. Fill in the Completion Report below.
- **Verification Commands:** `git status --short`

---

## Mandatory Final Completion Report Template

```markdown
# Web Phase 1 Completion Report — Web Foundation & Supabase Connection

## 1. Execution Status

- **Overall Result:** PASS / FAIL
- **Tasks Completed:** 8 / 8
- **Web-Only Boundary Check (`supabase/`, `apps/mobile/`, backend `docs/` `specs/` `tasks/`):** CLEAN (0 files touched)

## 2. Files Created / Modified

- `apps/web/package.json`, `pnpm-lock.yaml`
- `apps/web/lib/env.ts`
- `apps/web/lib/supabase/{client,server,proxy}.ts`, `apps/web/proxy.ts`
- `apps/web/lib/api/*`, `apps/web/components/turnstile-widget.tsx`
- `apps/web/app/dev/health/page.tsx`
- Tests: `apps/web/lib/**/__tests__/*`

## 3. Verification Results

| Check           | Command                       | Result    | Summary                                        |
| :-------------- | :---------------------------- | :-------- | :--------------------------------------------- |
| Typecheck       | `pnpm --filter web typecheck` | PASS/FAIL | 0 errors                                       |
| Lint            | `pnpm --filter web lint`      | PASS/FAIL | 0 errors                                       |
| Unit tests      | `pnpm --filter web test`      | PASS/FAIL | X passed, 0 failed                             |
| Build           | `pnpm --filter web build`     | PASS/FAIL | Production build OK                            |
| Health page     | Browser `/dev/health`         | PASS/FAIL | healthy, PostGIS version shown                 |
| Prod 404        | `next start` → `/dev/health`  | PASS/FAIL | 404                                            |
| Page regression | Browser spot-check            | PASS/FAIL | All existing pages unchanged, no console error |
| Secret scan     | grep + bundle check           | PASS/FAIL | No service-role key                            |

## 4. Deviations, Decisions, or Backend Gaps

- …

- Health page decision (2026-12-14): `/dev/health` passed all its checks, then `apps/web/app/dev/` was deleted at the developer's request. Spec §4.9 keeps the design in case it is needed again.

## 5. Readiness for Web Phase 2

- Confirm Supabase clients, proxy, API helpers and tests are ready for W02 (Auth & Profiles).
```

---

# Web Phase 1 Completion Report — Web Foundation & Supabase Connection (filled 2026-12-14)

## 1. Execution Status

- **Overall Result:** PASS
- **Tasks Completed:** 8 / 8
- **Web-Only Boundary Check:** CLEAN for W1 code. The only change outside `apps/web`, `web-specs` and `web-tasks` is the deletion of `supabase/.env.example`, which the developer requested separately; it is not part of W1 and should not be committed with it.

## 2. Files Created / Modified

- Modified: `apps/web/package.json` (`@supabase/supabase-js`, `@supabase/ssr`, dev `vitest`, `test` script), `pnpm-lock.yaml`
- New: `apps/web/lib/env.ts`
- New: `apps/web/lib/supabase/{client,server,proxy}.ts`, `apps/web/proxy.ts`
- New: `apps/web/lib/api/{edge-function,rpc-error,error-messages,idempotency}.ts`
- New: `apps/web/components/turnstile-widget.tsx` (`apps/web/app/dev/health/page.tsx` was created, verified and later removed)
- New: `apps/web/vitest.config.ts`, `apps/web/lib/api/__tests__/*.test.ts`
- Local only (git-ignored): `apps/web/.env` (Supabase + Turnstile values added next to `SHADCNBLOCKS_API_KEY`)

## 3. Verification Results

| Check           | Command                         | Result | Summary                                        |
| :-------------- | :------------------------------ | :----- | :--------------------------------------------- |
| Typecheck       | `pnpm --filter web typecheck`   | PASS   | 0 errors                                       |
| Lint            | `pnpm --filter web lint`        | PASS   | 0 errors                                       |
| Unit tests      | `pnpm --filter web test`        | PASS   | 16 passed in 4 files, 0 failed                 |
| Build           | `pnpm --filter web build`       | PASS   | Production build OK; Proxy registered          |
| Health page     | Browser `/dev/health`           | PASS   | healthy, staging, DB connected, PostGIS 3.3.7  |
| Prod 404        | `.next/server/app/dev/health`   | PASS   | Prerendered with status 404                    |
| Page regression | Browser `/`, `/admin`, `/login` | PASS   | Render as before, no console errors            |
| Secret scan     | grep + `.next` bundle check     | PASS   | Service-role key not in source or build output |

## 4. Deviations, Decisions, or Backend Gaps

- `vitest@5.1.2` declares Node `^22 || >=24`; the dev machine runs Node 20.19 and tests pass, but upgrade Node to 22 LTS to clear the peer warning.
- `/dev/health` calls `health` from the server, so `ALLOWED_ORIGINS` is not exercised in W1; browser-side Edge Function calls start in W03.

- Env decision (2026-12-14): `apps/web/.env.example` and `.env.local` removed at the developer's request; all web values live in the single git-ignored `apps/web/.env` (spec §4.1). `lib/__tests__/env.test.ts` was removed at the same request; `lib/env.ts` is covered by the `/dev/health` check instead.

## 5. Readiness for Web Phase 2

- Supabase browser/server clients, session proxy, API helpers and tests are ready for W02 (Auth & Profiles).
