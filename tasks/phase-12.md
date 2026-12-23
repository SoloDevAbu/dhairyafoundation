# Phase 12 tasks · Service cities and ambulance profiles

**Completed.** Prerequisite — verify [Phase 11](../tasks/phase-11.md) first. Read [the specification](../specs/phase-12-service-locations-and-ambulance-profiles.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **12.1 Resolve service cities**

  Add service_cities and driver_service_locations, active membership indexes, point validation, list_service_cities and resolve_service_city. Seed synthetic test boundaries only.

  **Verify** — Pune pickup resolves even when Mumbai has no coverage. Outside and ambiguous pins produce distinct errors. Duplicate memberships cannot multiply invitations.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223151048_phase12_service_cities.sql` (`service_cities` with GiST boundary & active indexes, `driver_service_locations` with `UNIQUE (rider_id, city_id)` and partial active index `(city_id, rider_id)`, RLS + explicit `REVOKE`/`GRANT`, `list_service_cities()`, `resolve_service_city()`, synthetic `pune`/`mumbai`/`silchar` boundaries in migration & `supabase/seed.sql`) and shared schemas in `packages/shared/src/schemas/ambulance-v2.ts`. Verified via `pnpm backend:verify`: `supabase/tests/integration/service_cities_and_ambulances.test.ts` steps `12.1a`–`12.1c` passed (15 integration files, 64 steps passed, 0 failed).

- [x] **12.2 Model vehicle identity and facilities**

  Allocate an owned pending rider identity for new applicants without granting driver privileges. Add ambulances, facility catalogue and assignments, primary vehicle constraints and registration RPCs. Map old vehicle identifiers into a pending review list. Keep historical type values.

  **Verify** — Reject duplicate registrations and duplicate active primaries. Check Basic, Medium and Advanced categories with separate facility sets.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223152603_phase12_ambulances_and_facilities.sql` (nullable legacy vehicle cols + `requests_enabled DEFAULT false` on `riders`, `ensure_pending_rider_identity()`, `ambulance_category` enum, `ambulances` with `idx_ambulances_one_approved_primary_per_rider` and `guard_ambulance_owner_immutable`, `ambulance_facilities` + 10 seeded facilities in migration & `supabase/seed.sql`, `ambulance_facility_assignments`, `list_facilities()`, `register_ambulance()`, `legacy_vehicle_reviews` + `enqueue_legacy_vehicles_for_review()` preserving historical `vehicle_type` without category/facility auto-inference). Verified via targeted `auth_profiles.test.ts` + `service_cities_and_ambulances.test.ts` (2 files, 12 steps passed) and full Phase 12 `pnpm backend:verify` (`12.2a`–`12.2c` passed).

- [x] **12.3 Store individual rates**

  Add positive integer driver rates, shared validation, update_driver_rate and restricted grants. Keep global fields for prior rides only.

  **Verify** — Reject zero, negative, excessive precision and cross-driver edits. Two drivers can save different prices on the same route.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223154246_phase12_driver_rates.sql` (`riders.rate_paise_per_km` `CHECK (rate_paise_per_km IS NULL OR rate_paise_per_km > 0)`, protected-column guard update, `get_my_session_context()` rate field, `update_driver_rate(p_rate_paise_per_km, p_idempotency_key)` permitting non-suspended applicants/drivers and blocking zero/negative/suspended/cross-driver edits), plus `parseRupeesPerKmToPaise`, `driverRatePaisePerKmSchema`, `driverRateRupeesPerKmSchema`, and `estimateV2FarePaise` in `packages/shared/src/schemas/ambulance-v2.ts`. Verified via `pnpm backend:verify` (all 15 integration files / 69 steps passed including `service_cities_and_ambulances.test.ts` `12.1a`–`12.3b`; 27 Deno unit tests passed; 12 `@workspace/shared` test files / 98 tests passed), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all 0 errors).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 13](phase-13.md) only after all three items pass.
