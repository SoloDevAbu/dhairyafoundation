# Phase 1 Tasks — Backend Foundation & Project Setup

> **Historical baseline · Phase 01.** Retain backend foundations and platform boundaries. Add intake controls in 11. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Specification Reference:** `specs/phase-01-backend-foundation.md`  
> **Architecture References:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`  
> **Strict Execution Boundary:** **BACKEND ONLY — DO NOT TOUCH `apps/web/**` OR `apps/mobile/**`.**

---

## Autonomous Agent Execution Protocol

Follow this exact loop from start to finish without waiting for manual prompting between tasks:

1. **Read First:** Read `AGENTS.md`, `docs/architecture.md`, `docs/api-contracts.md`, and `specs/phase-01-backend-foundation.md`.
2. **Execute Sequentially:** Complete Tasks `1.1` through `1.10` in order. Never skip dependencies.
3. **Auto-Verify Every Task:** Run every listed verification command for a task immediately after implementation. If any check fails, diagnose and fix it before moving on.
4. **Update Status Live:** Update the Progress Tracker checkboxes (`[ ]` -> `[x]`) in this file as each task passes all checks.
5. **Handle Conflicts Explicitly:** If you encounter an environment blocker (e.g., Docker daemon stopped, missing Supabase CLI/Deno binary) or spec contradiction, do NOT fake passing tests. Fix installable dev issues if permitted, or document the exact failure clearly in the Final Report.
6. **Final Audit & Direct Report:** After Task `1.10` passes (including verifying zero changes under `apps/web` and `apps/mobile`), output the filled **Phase 1 Completion Report** directly to the user.

---

## Progress Tracker

- [x] **Task 1.1:** Repository & Toolchain Preflight Inspection
- [x] **Task 1.2:** Initialize Supabase Local Workspace, Config & Environment Templates
- [x] **Task 1.3:** Create Baseline Migration (`pgcrypto`, `postgis`, `set_updated_at`, `backend_health_check`)
- [x] **Task 1.4:** Build `@workspace/shared` Core Constants, Envelope Types & Zod Primitives
- [x] **Task 1.5:** Wire Automated Supabase Database Type Generation into `@workspace/shared`
- [x] **Task 1.6:** Implement Supabase Edge Function Shared Runtime (`supabase/functions/_shared/**`)
- [x] **Task 1.7:** Implement `health` Edge Function (`supabase/functions/health/index.ts`)
- [x] **Task 1.8:** Implement Automated Unit, Parity & Integration Test Suites
- [x] **Task 1.9:** Wire Root Backend Scripts & Non-Destructive Turborepo Integration
- [x] **Task 1.10:** Full End-to-End Verification (`pnpm backend:verify`), Boundary Audit & Completion Report

---

## Detailed Task Breakdown

### Task 1.1 — Repository & Toolchain Preflight Inspection

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §2
- **Dependencies:** None
- **Expected Files Inspected (Read-Only):**
  - Root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.gitignore`
  - `packages/shared/package.json` and full file tree under `packages/shared/`
  - Check whether `supabase/` already exists
- **Implementation Requirements:**
  1. Inspect existing directory layout of `packages/shared/` (record exact source root, e.g., `src/` vs root folders, `tsconfig.json`, and existing `index.ts` files).
  2. Verify required CLI tools are installed and functional:
     - `pnpm --version`
     - `node --version`
     - `docker info` (confirm Docker daemon is running for local Supabase)
     - `supabase --version` (or `pnpm dlx supabase --version` / install `supabase` devDependency in root `package.json` if not installed globally)
     - `deno --version` (needed for Edge Function `deno check` and unit tests)
- **Verification Commands:**
  ```bash
  pnpm --version && node --version
  docker info >/dev/null && echo "Docker OK"
  supabase --version || npx supabase --version
  deno --version
  ```
- **Completion Criteria:** Exact `packages/shared` layout is known and all required local backend tools are verified working.

---

### Task 1.2 — Initialize Supabase Local Workspace, Config & Environment Templates

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.1, §4.2
- **Dependencies:** Task 1.1
- **Expected Files Affected:**
  - `supabase/config.toml`
  - `supabase/seed.sql`
  - `supabase/.env.example`
  - `docs/environments.md`
  - `.gitignore` (append-only protection if missing)
- **Implementation Requirements:**
  1. If `supabase/config.toml` does not exist, initialize it with `supabase init` (without overwriting existing repo files) and configure:
     - `project_id = "dhairyafoundation"`
     - API `schemas = ["public", "graphql_public"]`, `extra_search_path = ["public", "extensions"]`
     - Auth: enable Email+Password signup AND Phone+OTP signup (with deterministic local test OTP mapping supported by the installed Supabase CLI).
     - Storage: enabled with `file_size_limit = "5MiB"`.
     - Edge Function config: `[functions.health] verify_jwt = false`.
  2. Create idempotent `supabase/seed.sql` with a clean comment header and valid no-op statement (`SELECT 1;`).
  3. Create `supabase/.env.example` containing all environment keys specified in `specs/phase-01-backend-foundation.md` §4.2 with safe placeholder values.
  4. Create `docs/environments.md` documenting `local`, `staging`, and `production` setups, secret management (`supabase secrets set`), and forward-only migration workflow.
  5. Verify `.gitignore` ignores `.env`, `.env.local`, `.env.*.local`, `supabase/.env`, `supabase/.env.*`, and `supabase/.temp/` while keeping `*.env.example` tracked.
- **Verification Commands:**
  ```bash
  supabase status || supabase start
  git check-ignore -v supabase/.env && ! git check-ignore -q supabase/.env.example
  ```
- **Completion Criteria:** Local Supabase starts cleanly without config syntax errors, `.env` files are git-ignored, and `supabase/.env.example` + `docs/environments.md` are created.

---

### Task 1.3 — Create Baseline Migration (`pgcrypto`, `postgis`, `set_updated_at`, `backend_health_check`)

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.3, §5
- **Dependencies:** Task 1.2
- **Expected Files Affected:**
  - `supabase/migrations/<timestamp>_phase01_foundation_extensions.sql`
- **Implementation Requirements:**
  1. Generate a timestamped migration via `supabase migration new phase01_foundation_extensions`.
  2. Write idempotent SQL that:
     - Creates `extensions` schema if not exists.
     - Enables `pgcrypto` and `postgis` inside `extensions` schema.
     - Creates `public.set_updated_at()` trigger function with `SET search_path = public, pg_temp`.
     - Creates `public.backend_health_check()` returning `jsonb` (`db_ok`, `postgis_version`, `server_time_utc`) with `SECURITY DEFINER` and `SET search_path = public, extensions, pg_temp`.
     - Revokes `EXECUTE` on `public.backend_health_check()` from `PUBLIC`, `anon`, and `authenticated`, and grants `EXECUTE` strictly to `service_role`.
  3. Do NOT create Phase 2 domain tables in this migration.
- **Verification Commands:**
  ```bash
  supabase db reset
  # Verify extensions and function via psql against local DB
  ```
- **Completion Criteria:** `supabase db reset` runs cleanly twice in a row with exit code `0`, PostGIS reports a valid version, and `anon` cannot execute `backend_health_check()`.

---

### Task 1.4 — Build `@workspace/shared` Core Constants, Envelope Types & Zod Primitives

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.4; `docs/api-contracts.md` §2–§4
- **Dependencies:** Task 1.1
- **Expected Files Affected:**
  - `packages/shared/package.json` (preserve `"name": "@workspace/shared"`, add `zod` dependency and `vitest` / `typecheck` / `test` scripts if missing)
  - `packages/shared/<src-or-root>/constants/error-codes.ts`
  - `packages/shared/<src-or-root>/constants/domain.ts`
  - `packages/shared/<src-or-root>/schemas/primitives.ts`
  - `packages/shared/<src-or-root>/types/api.ts`
  - Existing barrel `index.ts` files inside `packages/shared/`
- **Implementation Requirements:**
  1. Respect the existing directory layout discovered in Task 1.1 and keep all existing exports intact.
  2. Implement all 22 canonical `ERROR_CODES` and `ERROR_HTTP_STATUS` matching `docs/api-contracts.md` §3 verbatim.
  3. Implement all domain enum arrays/types and `DEFAULT_OPERATIONAL_CONFIG` from `specs/phase-01-backend-foundation.md` §4.4.
  4. Implement Zod primitives (`uuidSchema`, `e164PhoneSchema`, `normalizeIndianPhone`, `coordinateSchema`, `paiseSchema`, `bloodGroupSchema`, `paginationQuerySchema`, `healthResponseDataSchema`).
  5. Implement generic API envelope types (`ApiMeta`, `PaginationMeta`, `ApiSuccessResponse<T>`, `ApiErrorDetail`, `ApiErrorResponse`, `ApiResponse<T>`).
  6. Keep zero React, Next.js, Expo, or Node-only module imports in `@workspace/shared`.
- **Verification Commands:**
  ```bash
  pnpm --filter @workspace/shared typecheck
  ```
- **Completion Criteria:** `@workspace/shared` compiles cleanly with strict TypeScript and exports all constants, schemas, and API types from its root entrypoint.

---

### Task 1.5 — Wire Automated Supabase Database Type Generation into `@workspace/shared`

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.4 (Item 6)
- **Dependencies:** Task 1.3, Task 1.4
- **Expected Files Affected:**
  - `packages/shared/<src-or-root>/types/database.types.ts` (generated)
  - `packages/shared/<src-or-root>/types/index.ts` and root `index.ts`
  - Root `package.json` (add `db:types` script)
- **Implementation Requirements:**
  1. Add a script (`db:types`) in root `package.json` that executes:
     `supabase gen types typescript --local --schema public > packages/shared/<exact-types-path>/database.types.ts`
  2. Run `pnpm db:types` against the running local Supabase instance.
  3. Re-export `Database`, `Json`, `Tables`, `TablesInsert`, `TablesUpdate`, and `Enums` (as present in generated output) from `@workspace/shared`.
- **Verification Commands:**
  ```bash
  pnpm db:types
  pnpm --filter @workspace/shared typecheck
  ```
- **Completion Criteria:** `database.types.ts` is generated automatically with no manual edits, includes `backend_health_check`, and `@workspace/shared` typechecks cleanly.

---

### Task 1.6 — Implement Supabase Edge Function Shared Runtime (`supabase/functions/_shared/**`)

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.5, §5, §6
- **Dependencies:** Task 1.2, Task 1.4
- **Expected Files Affected:**
  - `supabase/functions/deno.json`
  - `supabase/functions/_shared/error-codes.ts`
  - `supabase/functions/_shared/errors.ts`
  - `supabase/functions/_shared/env.ts`
  - `supabase/functions/_shared/cors.ts`
  - `supabase/functions/_shared/logger.ts`
  - `supabase/functions/_shared/response.ts`
  - `supabase/functions/_shared/validation.ts`
  - `supabase/functions/_shared/supabase.ts`
  - `supabase/functions/_shared/handler.ts`
- **Implementation Requirements:**
  1. Create `supabase/functions/deno.json` with strict TS compiler options and pinned imports for `@supabase/supabase-js` and `zod`.
  2. Implement each `_shared/*.ts` module strictly following `specs/phase-01-backend-foundation.md` §4.5:
     - Exact 22-code mirror in `error-codes.ts`.
     - `AppError` and `parsePgError()` parsing `[ERROR_CODE]` from `P0001` plus PG SQLSTATEs `23505`, `23503`, `23514`, `42501`.
     - `env.ts` enforcing `isTurnstileBypassEnabled()` returns `false` outside `APP_ENV=local`.
     - `cors.ts` handling `ALLOWED_ORIGINS` and `OPTIONS` preflight.
     - `logger.ts` recursively redacting sensitive keys (`authorization`, `apikey`, `secret`, `password`, `token`, `private_key`, `signature`).
     - `response.ts` producing canonical `{ ok: true, data, meta }` and `{ ok: false, error }` envelopes with `X-Request-Id`.
     - `validation.ts` distinguishing `INVALID_JSON` vs `VALIDATION_ERROR` with field-level details.
     - `supabase.ts` with `createServiceClient()`, `createUserClient(req)`, and `requireAuthenticatedUser(req)`.
     - `handler.ts` (`createEdgeHandler`) centralizing CORS, method enforcement (`405`), request IDs, logging, and error serialization.
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json supabase/functions/_shared/*.ts
  ```
- **Completion Criteria:** Every `_shared/*.ts` file passes strict `deno check` with zero type errors or warnings.

---

### Task 1.7 — Implement `health` Edge Function (`supabase/functions/health/index.ts`)

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §4.6
- **Dependencies:** Task 1.3, Task 1.6
- **Expected Files Affected:**
  - `supabase/functions/health/index.ts`
- **Implementation Requirements:**
  1. Implement `health` using `createEdgeHandler({ methods: ['GET'], handler })`.
  2. Call `createServiceClient().rpc('backend_health_check')`.
  3. On success, return HTTP `200` via `jsonSuccess()` with the exact response shape in `specs/phase-01-backend-foundation.md` §4.6 (`status: 'healthy'`, `service: 'dhairyafoundation-backend'`, `environment`, `database: { connected: true, postgis_version, server_time_utc }`).
  4. On DB failure, log error internally via structured logger and return HTTP `503` (or `INTERNAL_ERROR`) without exposing credentials or connection details.
- **Verification Commands:**
  ```bash
  deno check --config supabase/functions/deno.json supabase/functions/health/index.ts
  ```
- **Completion Criteria:** `health/index.ts` typechecks cleanly in Deno and serves via `supabase functions serve`.

---

### Task 1.8 — Implement Automated Unit, Parity & Integration Test Suites

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §6, §8
- **Dependencies:** Task 1.4, Task 1.5, Task 1.6, Task 1.7
- **Expected Files Affected:**
  - `packages/shared/**/__tests__/primitives.test.ts` (or matching test convention)
  - `packages/shared/**/__tests__/error-codes-parity.test.ts`
  - `supabase/tests/unit/errors.test.ts`
  - `supabase/tests/unit/response_validation_logger.test.ts`
  - `supabase/tests/unit/env_cors.test.ts`
  - `supabase/tests/integration/health.test.ts`
- **Implementation Requirements:**
  1. **`@workspace/shared` Unit Tests (Vitest):**
     - `normalizeIndianPhone()` valid 10-digit, `0`-prefixed, `91`-prefixed, E.164, and invalid inputs.
     - `coordinateSchema` valid/out-of-range lat/lng bounds.
     - `paiseSchema` rejects negatives and decimals.
     - `paginationQuerySchema` defaults and bounds (`page >= 1`, `1 <= page_size <= 100`).
     - **Parity Test:** Reads/imports `supabase/functions/_shared/error-codes.ts` (or compares exported/parsed constants) and asserts 100% key and HTTP-status parity with `@workspace/shared`'s `ERROR_CODES` and `ERROR_HTTP_STATUS`.
  2. **Deno Unit Tests (`supabase/tests/unit/`):**
     - `parsePgError()` for `[BOOKING_ALREADY_ASSIGNED]`, unknown `P0001`, `23505`, `23503`, `23514`, `42501`, and generic `Error`.
     - `parseJsonBody()` for valid body, malformed JSON (`INVALID_JSON`), and schema violation (`VALIDATION_ERROR`).
     - `logger` secret redaction (verifying `authorization`, `password`, `token`, `secret` values are replaced with `[REDACTED]`).
     - `env.ts` verifying `isTurnstileBypassEnabled()` is `false` when `APP_ENV=production` or `APP_ENV=staging` even if `TURNSTILE_BYPASS=true`.
     - `cors.ts` preflight headers for allowed vs disallowed origins.
     - `response.ts` canonical envelope structure and `X-Request-Id` echo/generation.
  3. **Local Integration Test (`supabase/tests/integration/health.test.ts`):**
     - Targets running local Supabase stack (reads local URL & anon key dynamically from `supabase status --output json` or env vars).
     - Verifies `GET /functions/v1/health` returns `200`, `ok: true`, `data.status === 'healthy'`, `data.database.connected === true`, valid `postgis_version`, and passes `healthResponseDataSchema`.
     - Verifies `OPTIONS /functions/v1/health` returns `204` with CORS headers.
     - Verifies `POST /functions/v1/health` returns `405` with canonical `{ ok: false, error: { code, message, request_id } }`.
     - Verifies calling `POST /rest/v1/rpc/backend_health_check` with `anon` key is DENIED (`401`/`403`/`404` — never `200`).
- **Verification Commands:**
  ```bash
  pnpm --filter @workspace/shared test
  deno test --allow-env --allow-net --config supabase/functions/deno.json supabase/tests/unit/
  ```
- **Completion Criteria:** All unit, parity, and integration tests pass deterministically with zero skipped tests.

---

### Task 1.9 — Wire Root Backend Scripts & Non-Destructive Turborepo Integration

- **Spec Reference:** `specs/phase-01-backend-foundation.md` §3.1, §8
- **Dependencies:** Task 1.5, Task 1.8
- **Expected Files Affected:**
  - Root `package.json` (add backend scripts only; do NOT modify existing web/mobile scripts)
  - Optional: `supabase/scripts/run-integration-tests.mjs` (or `.sh`) to boot `supabase functions serve --no-verify-jwt` ephemerally, wait for readiness, run integration tests, and cleanly terminate the child process on exit.
- **Implementation Requirements:**
  Add these standardized backend scripts to root `package.json`:
  - `supabase:start`: `supabase start`
  - `supabase:stop`: `supabase stop`
  - `supabase:reset`: `supabase db reset`
  -
