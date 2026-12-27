# Phase 19 tasks · Admin operations and backend hardening

**Completed.** Prerequisite — verified [Phase 18](../tasks/phase-18.md). Read [the specification](../specs/phase-19-admin-operations-and-hardening.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **19.1 Extend admin operations**

  Add city and facility management, paginated request monitoring, booking filters and no-show evidence. Extend driver, user, review, settings and complaint RPCs. Audit interventions.

  **Verify** — Exercise approve, reject, suspend, reactivate, service changes and missed pickup. A non-admin is denied. Suspension flags upcoming journeys and removes open interest.

  - *Evidence (hosted `noopwaopgqhfbreuooli`, `APP_ENV=staging`)*: `20261224140000_phase19_admin_operations.sql` + `20261224142000_phase19_no_show_idempotency_hash_fix.sql` pushed via `supabase db push --remote`; verified via `pnpm backend:verify` (`admin_v2_operations_and_hardening.test.ts` steps `19.1a`, `19.1b`, `19.1c`, `19.3`): `admin_manage_service_city` (`AMBIGUOUS_CITY` active overlap guard, idempotency, driver count preview), `admin_manage_facility`, `admin_list_requests` (coarse labels only, IST date filter), `admin_record_no_show` (contact attempts evidence, schedule block release, reminder suppression, idempotent replay), `admin_list_bookings`/`admin_list_riders` V2 filters, `admin_set_rider_status` & `admin_update_account_status` (flags confirmed/active bookings via `booking_events` + `v2_suspension_booking_alert` and invalidates open responses without silent cancellation/reassignment), `admin_update_complaint` (`assigned_to` + `booking_events` + complainant notice), and non-admin/suspended-admin denial.

- [x] **19.2 Measure reliability**

  Report recipients, responses, first response time, confirmations, cancellations and disputes by city. Add delivery backlog, stale reminder and overlap alerts. Check indexes for broadcast and calendar reads.

  **Verify** — A request with five accepts and one booking counts once in conversion. Failed pushes remain visible. Validate bounded queries on representative city data.

  - *Evidence (hosted `noopwaopgqhfbreuooli`, `APP_ENV=staging`)*: `20261224141000_phase19_reliability_metrics_and_indexes.sql` pushed via `supabase db push --remote`; verified via `pnpm backend:verify` (`admin_v2_operations_and_hardening.test.ts` step `19.1b & 19.2`): `admin_get_v2_funnel_metrics` (IST date bucketing, distinct request denominator: `2` requests, `5` acceptance events across `selected`/`not_selected`, `1` confirmation, `0.5` conversion, city/date groupings, `delivery_backlog.failed_intents >= 1`), `admin_get_dashboard_stats` (`v2` summary), bounded concurrent monitoring queries, and 9 composite/partial indexes + 100% RLS assertion passed.

- [x] **19.3 Audit and rehearse**

  Test grants, RLS, media paths, realtime access, concurrency, legacy intake gates and ledger reconciliation. Prepare the retirement inventory and release evidence.

  **Verify** — Require negative cross-user tests, complete backend verification and unchanged donation, receipt, blood, enquiry and historic booking fixtures. Keep production intake unchanged.

  - *Evidence (hosted `noopwaopgqhfbreuooli`, `APP_ENV=staging`)*: Updated `docs/phase-11-inventory.md` (`Phase 19 Pre-Cutover Retirement Inventory & Release Readiness`), `packages/shared` (`admin.ts`, `booking-v2.ts`, `fare-feedback.ts`, `database.types.ts`, `admin-schemas.test.ts`), and `admin_v2_operations_and_hardening.test.ts` (`19.3` negative matrix across anon, requester with forged `user_metadata`, unrelated user, driver, suspended admin, and active admin; PostgREST/Storage isolation; `backend_security_audit_snapshot()` `all_rls_enabled: true`; `paused`/`legacy` intake gates; 80G donation + webhook + masked PAN receipt, blood donor/request, contact enquiry, and V1 fare estimation). Full `pnpm backend:verify` passed (`ok | 22 passed (97 steps) | 0 failed`); `@workspace/shared` tests (`12 files, 107 tests`), lint, and typechecks (`shared`, `mobile`, `web`) passed; `public_service_settings.intake_mode` verified as `'legacy'`.

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 20](phase-20.md) only after all three items pass.
