# Phase 11 tasks · Migration foundation

**Completed.** Prerequisite — review the [baseline inventory](../docs/migration-roadmap.md) and current contracts first. Read [the specification](../specs/phase-11-booking-architecture-migration.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **11.1 Inventory the legacy path**

  Trace create-booking, respond-booking-offer, manual assignment, cancellation, offer cron, triggers, partial unique indexes, RLS, Realtime and shared schemas to callers. Capture anonymized fixture counts by status and ledger totals.

  **Verify** — Reconcile a fixture with an open offer, an active ride, a completed cash trip and a captured online payment. Record each dependency and owner.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`, `RAZORPAY_DEMO_MODE=true`):** Documented full caller-to-RPC/index/trigger/RLS inventory and disposition in [phase-11-inventory.md](../docs/phase-11-inventory.md). Ran `pnpm backend:verify` (including `supabase/tests/integration/migration_foundation.test.ts` step `11.1`, `live_location_and_ride_lifecycle.test.ts`, and `payments_and_donations.test.ts` — 14 integration files, 61 steps passed, 0 failed): reconciled fixture `statusCounts: { offering: 1, in_progress: 1, completed: 2 }`, `cashCommissionPaise: 200`, `onlineCommissionPaise: 400`, `onlineRiderNetPaise: 19600`.

- [x] **11.2 Introduce compatibility controls**

  Define legacy, paused and v2 intake modes in service settings. Default to legacy. Apply the gate inside creation RPCs and Edge entry points. Preserve service of existing trips.

  **Verify** — Exercise all modes including direct RPC calls. Paused rejects new writes while active progress and payment callbacks still work.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added forward-only migration `supabase/migrations/20261223144627_phase11_intake_mode_and_gates.sql` (`public.intake_mode` enum, `service_settings.intake_mode` default `'legacy'`, `public_service_settings.intake_mode`, `admin_update_service_settings` support with audit logging, `assert_legacy_intake_enabled`, `assert_legacy_offer_response_enabled`, `assert_v2_intake_enabled`, and gates inside `create_booking_and_dispatch_wave`, `dispatch_next_booking_wave`, `accept_booking_offer`, `reject_booking_offer`), plus Edge gates in `supabase/functions/_shared/intake.ts`, `create-booking`, and `respond-booking-offer`. Verified via `pnpm backend:verify`: `supabase/tests/unit/intake_gate.test.ts` (3/3 passed) and `supabase/tests/integration/migration_foundation.test.ts` step `11.2` passed across `legacy`, `paused` (`409 INTAKE_PAUSED`), and `v2` (`409 CLIENT_UPGRADE_REQUIRED`) for both Edge and direct RPC calls while `update-ride-status`, `cancel-booking`, `respond-booking-offer` drain (in `paused`), and `razorpay-webhook` remained operational.

- [x] **11.3 Version shared contracts**

  Define disjoint request, response and booking schemas, V2 failure codes and legacy decoding in @workspace/shared. Add parity and fixture tests.

  **Verify** — Old statuses still deserialize. Invalid cross-state transitions fail. No application dependency enters shared.

  - **Evidence (2026-12-23):** Added disjoint V2 request, response, comparison, scheduling, and booking schemas + `decodeBookingRecord` / `decodeLegacyBookingStatus` / `decodeLegacyOfferStatus` in `packages/shared/src/schemas/booking-v2.ts`, V2 constants and transition maps in `packages/shared/src/constants/domain.ts`, `intake_mode` in `packages/shared/src/schemas/admin.ts`, and 16 V2/compatibility failure codes in `packages/shared/src/constants/error-codes.ts` mirrored identically in `supabase/functions/_shared/error-codes.ts` (38 total codes). Verified via `pnpm backend:verify` (`@workspace/shared` `vitest`: 11 files, 92 tests passed including `booking-v2-schemas.test.ts` and `error-codes-parity.test.ts`; `tsc --noEmit`: 0 errors; `eslint`: 0 errors).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 12](phase-12.md) only after all three items pass.
