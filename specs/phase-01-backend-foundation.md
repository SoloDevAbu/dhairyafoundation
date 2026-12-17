# Phase 1 Specification — Backend Foundation & Project Setup

> **Historical baseline · Phase 01.** Retain backend foundations and platform boundaries. Add intake controls in 11. See the [V2 roadmap](../docs/migration-roadmap.md). Preserve this record and its checkboxes. Use the new trackers for implementation.

> **Phase:** 01 of 10  
> **Status:** Ready for Implementation  
> **Depends On:** `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/001–004`  
> **Execution Scope:** **STRICTLY BACKEND ONLY**

---

## 1. Objective

Establish a production-grade, repeatable, and testable Supabase backend foundation inside the already-bootstrapped Turborepo monorepo. Upon completion of Phase 1, any future backend phase (Phases 2–10) can add SQL migrations, PostgreSQL RPCs, RLS policies, and Deno Edge Functions using standardized envelopes, typed validation, automated database type generation into `@workspace/shared`, and a single automated verification pipeline.

---

## 2. Hard Boundaries & Repository Preservation Rules

### 2.1 Strictly Forbidden Modifications (Zero-Touch Guardrail)

The implementing agent **MUST NOT** create, modify, rename, or delete any files inside:

- `apps/web/**` (Next.js public website and admin dashboard)
- `apps/mobile/**` (Expo React Native mobile application)
- `.agents/skills/**` or `AGENTS.md` (unless an explicit contradiction requires an ADR first)

### 2.2 Preserve Bootstrapped Configuration

- The repository is already initialized with `pnpm` + Turborepo, `apps/web`, `apps/mobile`, and `packages/shared` (package name: **`@workspace/shared`**).
- **Inspect before editing:** Always inspect `package.json`, `turbo.json`, `.gitignore`, and `packages/shared/**` before writing files.
- Keep `"name": "@workspace/shared"` unchanged and preserve all existing directory structures and `index.ts` entrypoints.
- Do **not** introduce Redis, Kafka, BullMQ, Express/NestJS, Docker Compose app services, or any non-Supabase backend infrastructure.

---

## 3. Scope

### 3.1 In Scope

1. **Local Supabase Workspace & CLI Setup:** `supabase/config.toml`, `supabase/migrations/`, `supabase/functions/`, `supabase/tests/`, and idempotent `supabase/seed.sql`.
2. **Environment Management:** `.env.example` templates and documentation covering `local`, `staging`, and `production` environments, plus strict `.gitignore` secret protection.
3. **Baseline Migration & Extensions:** Initial forward-only SQL migration enabling `pgcrypto` and `postgis` (in the `extensions` schema) and creating the reusable `public.set_updated_at()` trigger helper.
4. **Shared Backend Contracts (`@workspace/shared`):** Canonical error code registry, domain enums/constants, primitive Zod schemas, and standard API response envelope types.
5. **Automated Database Type Generation:** Script generating `database.types.ts` directly from the local Supabase PostgreSQL schema into `@workspace/shared`.
6. **Edge Function Shared Runtime (`supabase/functions/_shared/`):** Standardized Deno configuration (`deno.json`), CORS handler, structured JSON logger with secret redaction, env loader, Zod request validator, `AppError` & PostgreSQL `P0001` error parser, standard JSON response builders, and Supabase client/auth helpers.
7. **Baseline Health Edge Function (`supabase/functions/health/`):** Public `GET` endpoint validating Edge Function boot, CORS, request ID propagation, and live PostgreSQL + PostGIS connectivity.
8. **Automated Test & Verification Pipeline:** Unit tests for `@workspace/shared`, Deno unit tests for `_shared/`, integration tests against local Supabase + `health` Edge Function, and a single root command (`pnpm backend:verify`) executing all checks automatically.

### 3.2 Explicit Out of Scope (Do NOT Implement in Phase 1)

- Application domain tables (`profiles`, `riders`, `bookings`, `blood_donors`, etc.) — **Phase 2**.
- RLS policies and Auth triggers — **Phase 2 & Phase 3**.
- Razorpay SDK/webhook handlers — **Phase 5**.
- PostGIS dispatch matching RPCs or `pg_cron` jobs — **Phase 6**.
- FCM push notification delivery — **Phase 9**.
- Any UI screens, API hooks, or components in `apps/web` or `apps/mobile`.

---

## 4. Detailed Functional & Technical Requirements

### 4.1 Supabase Local Configuration (`supabase/config.toml`)

Initialize or configure `supabase/config.toml` for project ID `dhairyafoundation` with:

- PostgreSQL major version **15** (or current Supabase CLI default >= 15 supporting PostGIS).
- API exposed schemas: `["public", "graphql_public"]`, extra search path: `["public", "extensions"]`.
- Auth enabled for **both**:
  - Email + Password signup/login (`[auth.email] enable_signup = true`).
  - Phone + OTP signup/login (`[auth.sms] enable_signup = true`, with local test OTP map configured for deterministic local testing, e.g., `test_otp = { "919999999999" = "123456" }` or equivalent valid TOML syntax supported by the installed Supabase CLI version).
- Edge Functions enabled (`[edge_runtime] enabled = true`) with per-function `verify_jwt = false` configured explicitly ONLY for `health` (and later public/webhook functions) so auth enforcement is explicit and testable.
- Storage enabled (`[storage] enabled = true`, `file_size_limit = "5MiB"`).
- `supabase/seed.sql` exists and is idempotent (safe to run repeatedly on `supabase db reset`). In Phase 1, `seed.sql` contains a clean comment header and valid no-op/baseline SQL ready for Phase 2 seed data.

### 4.2 Environment Configuration (Local / Staging / Production)

Create environment templates (never commit real secrets):

1. **Root / Backend template (`supabase/.env.example`)** documenting every backend secret and config variable grouped by environment concern:
   - `APP_ENV` (`local` | `staging` | `production`)
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `ALLOWED_ORIGINS` (comma-separated CORS origins, e.g. `http://localhost:3000`)
   - `TURNSTILE_SECRET_KEY`, `TURNSTILE_BYPASS` (`true` allowed ONLY when `APP_ENV=local`)
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (placeholders for Phase 5)
   - `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` (placeholders for Phase 9)
2. **Documentation (`docs/environments.md`):** Concise operational guide detailing:
   - Exact differences between `local`, `staging`, and `production` (Supabase project linking, Razorpay Test vs Live, Turnstile bypass rule, secrets via `supabase secrets set`).
   - Exact migration commands (`supabase migration new`, `supabase db reset`, `supabase db push` for staging/prod — strictly forward-only, never manual dashboard edits).
3. **`.gitignore` Verification:** Ensure `.env`, `.env.local`, `.env.*.local`, `supabase/.env`, `supabase/.env.*`, and `supabase/.temp/` are ignored, while `.env.example` and `supabase/.env.example` are explicitly tracked.

### 4.3 Baseline Migration (`supabase/migrations/`)

Create the first timestamped migration `<YYYYMMDDHHMMSS>_phase01_foundation_extensions.sql`:

- Ensure schema `extensions` exists (`CREATE SCHEMA IF NOT EXISTS extensions;`).
- Enable extensions idempotently:
  - `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;`
  - `CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;`
- Create shared utility trigger function:
  ```sql
  CREATE OR REPLACE FUNCTION public.set_updated_at()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = public, pg_temp
  AS $$
  BEGIN
    NEW.updated_at = now();
    RETURN NEW;
  END;
  $$;
  ```
- Create lightweight read-only diagnostic RPC `public.backend_health_check()` returning JSONB with `{ db_ok: true, postgis_version: extensions.postgis_lib_version(), server_time_utc: now() }`, with `SET search_path = public, extensions, pg_temp`, granted only to `service_role` (never exposed to `anon` or `authenticated` directly; invoked solely by the `health` Edge Function).

### 4.4 Shared Package Contracts (`packages/shared` — `@workspace/shared`)

Inspect the existing directory structure of `packages/shared` first and place the following framework-independent modules cleanly within its existing layout, re-exporting everything from the package root `index.ts`:

1. **Dependencies:** Ensure `zod` is installed in `packages/shared` (and `vitest` / `typescript` available for testing & typechecking). Keep **zero** React, Next.js, Expo, or Node-only runtime imports in source files.
2. **Error Codes (`constants/error-codes.ts`):**
   - Export `ERROR_CODES` as a `const` object containing all 22 canonical codes from `docs/api-contracts.md` Section 3 (`VALIDATION_ERROR`, `INVALID_JSON`, `OUT_OF_SERVICE_AREA`, `INVALID_STATE_TRANSITION`, `AUTH_REQUIRED`, `FORBIDDEN`, `ACCOUNT_SUSPENDED`, `RIDER_NOT_APPROVED`, `SUBSCRIPTION_REQUIRED`, `TURNSTILE_FAILED`, `WEBHOOK_SIGNATURE_INVALID`, `NOT_FOUND`, `CONFLICT`, `ACTIVE_BOOKING_EXISTS`, `BOOKING_ALREADY_ASSIGNED`, `OFFER_EXPIRED`, `RIDER_ALREADY_BUSY`, `RIDER_LOCATION_STALE`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMIT_EXCEEDED`, `EXTERNAL_PROVIDER_ERROR`, `INTERNAL_ERROR`).
   - Export `ErrorCode` union type and `ERROR_HTTP_STATUS: Record<ErrorCode, number>` matching `docs/api-contracts.md` exactly.
3. **Domain Constants (`constants/domain.ts`):**
   - `USER_ROLES`, `ACCOUNT_STATUSES`, `RIDER_APPROVAL_STATUSES`, `RIDER_DOCUMENT_TYPES`, `SUBSCRIPTION_STATUSES`, `PAYMENT_STATUSES`, `BOOKING_STATUSES`, `ACTIVE_BOOKING_STATUSES`, `TERMINAL_BOOKING_STATUSES`, `OFFER_STATUSES`, `FARE_CHANGE_STATUSES`, `FARE_DISPUTE_STATUSES`, `BLOOD_GROUPS`, `BLOOD_REQUEST_URGENCIES`, `BLOOD_REQUEST_STATUSES`, `COMPLAINT_CATEGORIES`, `COMPLAINT_STATUSES`, `DEVICE_PLATFORMS`.
   - `DEFAULT_OPERATIONAL_CONFIG` (e.g., `IDLE_LOCATION_INTERVAL_SECONDS: 20`, `ACTIVE_RIDE_LOCATION_INTERVAL_SECONDS: 10`, `LOCATION_STALE_SECONDS: 60`, `DEFAULT_PAGE_SIZE: 20`, `MAX_PAGE_SIZE: 100`, `MAX_DOCUMENT_BYTES: 5 * 1024 * 1024`).
4. **Primitive Zod Schemas (`schemas/primitives.ts`):**
   - `uuidSchema`: valid UUID string.
   - `e164PhoneSchema`: matches `/^\+[1-9]\d{7,14}$/`.
   - `normalizeIndianPhone(raw: string): string`: strips whitespace/hyphens/parentheses; converts 10-digit Indian mobile numbers starting with `[6-9]` to `+91XXXXXXXXXX`; converts `0[6-9]\d{9}` or `91[6-9]\d{9}` to `+91XXXXXXXXXX`; leaves valid E.164 untouched.
   - `coordinateSchema`: `z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })`.
   - `paiseSchema`: `z.number().int().min(0)`.
   - `bloodGroupSchema`: `z.enum(BLOOD_GROUPS)`.
   - `paginationQuerySchema`: `page` (coerced int >= 1, default 1), `page_size` (coerced int 1..100, default 20), `sort_dir` (`'asc' | 'desc'`, default `'desc'`).
   - `healthResponseDataSchema`: validates the `health` endpoint's `data` payload.
5. **API Envelope Types (`types/api.ts`):**
   - `ApiMeta`, `PaginationMeta`, `ApiSuccessResponse<T>`, `ApiErrorDetail`, `ApiErrorResponse`, `ApiResponse<T>`.
6. **Generated Database Types (`types/database.types.ts`):**
   - Generated automatically via `supabase gen types typescript --local` and exported from `@workspace/shared` (`export type { Database, Json, Tables, Enums } from './types/database.types'`).

### 4.5 Edge Function Runtime Foundation (`supabase/functions/`)

> **Bundler Portability Rule:** Supabase CLI bundles Edge Functions relative to `supabase/functions/`. To prevent deployment bundler failures across Deno and Node/pnpm workspaces, place Deno runtime modules inside `supabase/functions/_shared/` with `supabase/functions/deno.json` pinning exact imports (`@supabase/supabase-js` and `zod`), and enforce a **mandatory automated parity test** asserting that `supabase/functions/_shared/error-codes.ts` matches `packages/shared` `ERROR_CODES` and `ERROR_HTTP_STATUS` identically (zero drift).

Required files inside `supabase/functions/`:

1. **`supabase/functions/deno.json`:**
   - Strict TypeScript compiler options (`strict: true`, `noImplicitAny: true`).
   - Explicit pinned `imports` map for `@supabase/supabase-js` (via `jsr:` or `npm:` supported by installed Supabase Edge Runtime) and `zod`.
2. **`supabase/functions/_shared/error-codes.ts`:**
   - Exact mirror of canonical `ERROR_CODES` and `ERROR_HTTP_STATUS` (verified by automated parity test).
3. **`supabase/functions/_shared/errors.ts`:**
   - `AppError` class (`code: ErrorCode`, `message: string`, `status: number`, `details?: Record<string, unknown>`, `cause?: unknown`).
   - `parsePgError(err: unknown): AppError`:
     - Parses PostgreSQL `P0001` messages formatted as `[ERROR_CODE] Human message` into the matching `AppError` and HTTP status.
     - Maps PostgreSQL unique violation (`23505`) to `CONFLICT`, foreign key violation (`23503`) to `VALIDATION_ERROR`, check violation (`23514`) to `VALIDATION_ERROR`, and insufficient privilege (`42501`) to `FORBIDDEN`.
     - Falls back safely to `INTERNAL_ERROR` (`500`) with a generic safe message (never leaking raw SQL or table details to clients).
4. **`supabase/functions/_shared/env.ts`:**
   - `getRequiredEnv(name: string): string` (throws `INTERNAL_ERROR` if missing/empty).
   - `getOptionalEnv(name: string, fallback: string): string`.
   - `getAppEnv(): 'local' | 'staging' | 'production'`.
   - `isTurnstileBypassEnabled(): boolean` — returns `true` **ONLY** when `APP_ENV === 'local'` AND `TURNSTILE_BYPASS === 'true'`; throws or forces `false` in `staging`/`production`.
5. **`supabase/functions/_shared/cors.ts`:**
   - Parses `ALLOWED_ORIGINS` env var; supports `http://localhost:3000` default in `local`.
   - Exposes `buildCorsHeaders(req: Request)` and `handleCorsPreflight(req: Request): Response | null`.
   - Allows `Authorization`, `Content-Type`, `X-Client-Info`, `Apikey`, `X-Request-Id`, `Idempotency-Key`, `X-Turnstile-Token`.
6. **`supabase/functions/_shared/logger.ts`:**
   - Structured JSON logger (`info`, `warn`, `error`) emitting `{ level, timestamp, request_id, event, ...meta }`.
   - Recursively redacts any key matching `/authorization|apikey|api_key|secret|password|token|private_key|signature/i` to `"[REDACTED]"` before serialization.
7. **`supabase/functions/_shared/response.ts`:**
   - `getOrCreateRequestId(req: Request): string` (uses valid incoming `X-Request-Id` or generates `crypto.randomUUID()`).
   - `jsonSuccess<T>(req, data, options?: { status?: number; requestId?: string; pagination?: PaginationMeta }): Response` -> emits canonical `{ ok: true, data, meta: { request_id, timestamp, ... } }` + `X-Request-Id` header + CORS headers.
   - `jsonError(req, err: unknown, requestId?: string): Response` -> converts `AppError`, ZodError, PG error, or unknown error into canonical `{ ok: false, error: { code, message, details, request_id } }` + CORS headers.
8. **`supabase/functions/_shared/validation.ts`:**
   - `parseJsonBody<T>(req: Request, schema: ZodSchema<T>): Promise<T>`:
     - Rejects invalid/unparseable JSON with `AppError('INVALID_JSON', ...)`.
     - Validates with Zod; on failure throws `AppError('VALIDATION_ERROR', 'Request validation failed.', { field_errors: ... })`.
9. **`supabase/functions/_shared/supabase.ts`:**
   - `createServiceClient()` — uses `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` with `{ auth: { persistSession: false, autoRefreshToken: false } }`.
   - `createUserClient(req: Request)` — forwards the caller's `Authorization` header with `SUPABASE_ANON_KEY` (preserving RLS).
   - `requireAuthenticatedUser(req: Request)` — validates JWT via `userClient.auth.getUser()`, throwing `AppError('AUTH_REQUIRED', ...)` if missing/invalid.
10. **`supabase/functions/_shared/handler.ts`:**
    - `createEdgeHandler({ methods, handler })` wrapper that automatically handles:
      - `OPTIONS` CORS preflight,
      - HTTP method validation (returning `405` with canonical error envelope for disallowed methods),
      - `requestId` creation and propagation,
      - Structured request start/finish/error logging,
      - Top-level `try/catch` converting any thrown error into `jsonError(...)`.

### 4.6 Baseline Health Edge Function (`supabase/functions/health/index.ts`)

- **Method:** `GET /functions/v1/health` (JWT not required; configured with `verify_jwt = false` in `supabase/config.toml`).
- **Behavior:**
  - Calls `serviceClient.rpc('backend_health_check')` to prove PostgreSQL + PostGIS connectivity.
  - Returns HTTP `200` with canonical success envelope:
    ```json
    {
      "ok": true,
      "data": {
        "status": "healthy",
        "service": "dhairyafoundation-backend",
        "environment": "local",
        "database": {
          "connected": true,
          "postgis_version": "3.x.x",
          "server_time_utc": "2026-12-03T15:00:00.000Z"
        }
      },
      "meta": {
        "request_id": "<uuid>",
        "timestamp": "<iso8601>"
      }
    }
    ```
  - If the database check fails, logs the error internally and returns HTTP `503` (or `500`) using the canonical error envelope without exposing connection strings or credentials.

---

## 5. Security & Authorization Requirements

1. **Zero Secret Leakage:** No real keys, service-role JWTs, or credentials may exist in `supabase/config.toml`, `supabase/migrations/`, `supabase/seed.sql`, `packages/shared/`, or git-tracked `.env*` files.
2. **Restricted Diagnostic RPC:** `public.backend_health_check()` must revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`, granting `EXECUTE` strictly to `service_role`.
3. **Production Turnstile Safety:** `isTurnstileBypassEnabled()` MUST refuse to bypass outside `APP_ENV=local`.
4. **Log Redaction:** Unit tests must prove that secrets/tokens/passwords passed to the logger are redacted before output.
5. **Safe Error Responses:** Unknown exceptions caught by `jsonError()` MUST return generic `INTERNAL_ERROR` messages without stack traces or SQL snippets.

---

## 6. Error Scenarios & Edge Cases

| Scenario                                                                          | Expected Behavior                                                                                  |
| :-------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| Malformed JSON sent to `parseJsonBody()`                                          | Throws `AppError('INVALID_JSON')` -> HTTP `400` canonical error envelope                           |
| Valid JSON failing Zod validation                                                 | Throws `AppError('VALIDATION_ERROR')` with structured `details.field_errors` -> HTTP `400`         |
| PostgreSQL RPC raises `P0001` with `[BOOKING_ALREADY_ASSIGNED] Already taken`     | `parsePgError()` maps to `code: 'BOOKING_ALREADY_ASSIGNED'`, HTTP `409`, message `'Already taken'` |
| PostgreSQL raises `P0001` with unknown/unprefixed message                         | Safely maps to `INTERNAL_ERROR` (`500`) without leaking raw SQL                                    |
| `POST /functions/v1/health` (wrong HTTP method)                                   | Returns HTTP `405` in canonical error envelope (`ok: false`)                                       |
| `OPTIONS /functions/v1/health` from allowed origin                                | Returns HTTP `204` with proper `Access-Control-Allow-*` headers                                    |
| Missing `Authorization` header on `requireAuthenticatedUser()`                    | Throws `AppError('AUTH_REQUIRED')` -> HTTP `401`                                                   |
| `TURNSTILE_BYPASS=true` while `APP_ENV=production`                                | `isTurnstileBypassEnabled()` returns `false` (never bypasses in staging/prod)                      |
| Error code added to `@workspace/shared` but forgotten in `_shared/error-codes.ts` | Automated parity test FAILS immediately                                                            |

---

## 7. Dependencies on Other Phases

- **Upstream Dependencies:** Foundational docs (`docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, `docs/decisions/001–004`) and bootstrapped monorepo.
- **Downstream Dependents:** Phases 2 through 10 all depend on Phase 1's migration pipeline, `set_updated_at()`, PostGIS extension, `@workspace/shared` types/schemas, `db:types` generation script, Edge Function `_shared/` runtime, and `backend:verify` test runner.

---

## 8. Acceptance Criteria (Definition of Done)

Phase 1 is **complete** if and only if ALL criteria below pass automatically:

1. `supabase start
