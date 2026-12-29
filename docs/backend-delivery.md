# Backend delivery

## B01 · Migration transport decision

The hosted development project accepts Management API calls from Cloud. Direct PostgreSQL DNS failed. Keep the CLI default and opt into HTTPS on Node 24 with the CLI project linked, SUPABASE_URL matching it and SUPABASE_ACCESS_TOKEN provided through the environment.

1. From the root run `node --use-env-proxy supabase/scripts/https-migrations.mjs` for a version-only preview. Review every pending file and the project link first. Version comparison cannot detect edits to an applied file.
2. Use only reviewed transactional migrations with no transaction control or psql commands. Never run concurrent deploys. Use `--apply` to apply each pending file atomically with its history row. The statements array stores the whole file as one entry. On timeout inspect remote history and schema before retrying. Correct applied changes with a new forward migration.
3. Run `pnpm db:types` and inspect the generated public contracts. Run `pnpm backend:verify --https` on the development project for deployment, regeneration and tests. This route excludes seed replay. It writes test data and redeploys all functions. Never point it at production.

## Release checklist

For each change review RLS, grants, ownership, audit data and retry behavior. Check anonymous, owner, unrelated and admin access as applicable. Keep the Phase 19 booking contracts and deploy additive SQL before functions that require it.

- B02 covers sessions, profiles and calendar ownership.
- B03–B07 cover aid, volunteers, CSR, camps and donor responses.
- B08 verifies generated database and shared contracts.
- B09–B11 cover public intake, tracking and donor APIs.
- B12–B13 exercise simulated payments and notifications.
- B14–B15 verify permissions, lifecycle tests, migration history and API handoff.

## B08–B15 · Integration handoff

Use the exports in `@workspace/shared/schemas` for input validation and the generated public database types for RPC arguments. The request contracts are documented here.

| Domain | Contract |
| --- | --- |
| Profile, nullable rider session and schedule revision | [B02](decisions/B02-profile-calendar.md) |
| Aid intake, tracking, file replacement and review | [B03 and B09](../specs/phase-B03-medical-aid.md) |
| Volunteer, CSR and camps | [B04–B06 and B10](../specs/phase-B04-community.md) |
| Blood request identity and donor consent | [B07 and B11](decisions/B07-blood-responses.md) |

For development, an active admin can record a committee decision and a hospital transfer. The NGO must confirm beneficiary, approval policy and secure delivery of the one-time replacement code outside the application. No transfer is initiated by these APIs. Tracking omits financial amounts. Rejecting an aid case ends it. Keep the API credentials and all service-role operations server-side.

### Provider simulation

Run `pnpm backend:test:providers` with Deno 2 on PATH. After dependency resolution the runner denies network access to the test code. It exercises demo order outcomes, signed webhook checks, idempotency, mock FCM delivery, token retirement and retries. Never install dummy provider credentials in hosted secrets. Validate actual credentials, device receipt and external settlement separately before launch.

### Repeat verification

On a proxy-based Node 24 cloud runner set `NODE_USE_ENV_PROXY=1` for hosted health requests. After a successful deployment, `pnpm backend:verify --already-deployed` checks migration versions, skips deployment and runs health, type generation, lint, type checks, unit and hosted integration tests. It still creates fixtures and updates development settings temporarily. Run suites serially. Confirm function deployment separately before using this mode.

### Development verification record

The B01–B15 deployment matched 63 migration versions and all 31 expected active functions. The seven new tables have RLS and no direct client insert, update or delete grants. Shared lint and type checks passed, along with 107 shared tests and 37 Deno unit tests (including 13 offline provider tests).

The hosted suite passed 23 tests with 98 steps and failed one community test. Repeated manual runs had already used the IP budget. The sixth application returned HTTP 429 before the expected duplicate HTTP 409. The unchanged community test passed after the window reset. Allow a fresh 15-minute window before repeating public intake tests on the same IP. The additional guest aid multipart, private download denial and tracking test passed separately.
