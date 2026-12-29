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
