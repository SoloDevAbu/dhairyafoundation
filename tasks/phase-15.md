# Phase 15 tasks · Ambulance requests and broadcasting

**Completed.** Prerequisite — verify [Phase 14](../tasks/phase-14.md) first. Read [the specification](../specs/phase-15-ambulance-requests-and-broadcasting.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **15.1 Create the request**

  Add request, recipient and pending response relations, RLS, event links, expiry settings and create_ambulance_request. Validate both pins, compute distance once and enforce owner, idempotency and abuse limits.

  **Verify** — Duplicate submission returns one ID and one recipient set. Another open request is rejected. An invalid pickup never sends invitations.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223170000_phase15_requests_recipients_and_responses.sql` (`service_settings.request_expiry_seconds`, `request_rate_limit_max`, `request_rate_limit_window_seconds` with `admin_update_service_settings()`, `v2_request_status` & `v2_response_status` enums, `ambulance_requests` with one-collecting-per-user partial unique index and state trigger, `request_recipients`, `driver_responses` with composite FK and one-selected-per-request partial unique index, extended `booking_events` and `notifications` with normalized intent uniqueness, strict RLS hiding `ambulance_requests` from drivers, `private.derive_coarse_route_label()`, and `public.create_ambulance_request()`) plus `supabase/functions/create-ambulance-request/index.ts`, `supabase/functions/_shared/intake.ts` (`assertEdgeV2IntakeEnabled`), and `supabase/config.toml` (`verify_jwt = false`). Verified via `pnpm backend:verify` (`ambulance_requests_and_broadcasting.test.ts` step `15.1` passed).

- [x] **15.2 Broadcast by pickup city**

  Resolve approved coverage and feasible slots. Commit recipients, invitations and notification intents together. Deliver via bounded Edge batches and expose list_incoming_requests.

  **Verify** — Ten eligible Pune drivers each receive an inbox entry. Include one without live GPS. Exclude another city, opted-out, unverified, blocked and unavailable drivers. Simulate invalid tokens and retry.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223171000_phase15_broadcast_and_incoming_requests.sql` (`list_incoming_requests()`, `claim_due_notification_intents()`, `finalize_notification_intent_delivery()`), `supabase/functions/_shared/v2-notifications.ts`, `supabase/functions/deliver-booking-notifications/index.ts`, and `supabase/tests/unit/v2_notifications.test.ts` (testing obsolete superseding, empty-token skipping, 404/UNREGISTERED token retirement, 503 retry backoff scheduling, and retry exhaustion). Verified via `pnpm backend:verify` (`ambulance_requests_and_broadcasting.test.ts` step `15.2` passed with 10 eligible Pune drivers including no-GPS/no-token and stale-GPS drivers while excluding self, Mumbai, opted-out, unverified, dues-blocked, unavailable, and suspended drivers, plus strict inbox privacy and token retirement).

- [x] **15.3 Close idle requests**

  Add get_my_requests, cancel_ambulance_request, expire_ambulance_requests and the request expiry job. Enforce the deadline synchronously too.

  **Verify** — Zero recipients closes immediately. A silent audience expires after the configured deadline. Repeated cleanup is safe. Retry creates a new ID only after closure.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223172000_phase15_my_requests_cancel_and_expiry.sql` (`get_my_requests()`, `cancel_ambulance_request()` with synchronous deadline closure as `expired` and pending/accepted response invalidation, idempotent `expire_ambulance_requests()`, `dispatch_due_booking_notifications_cron()`, and defensive `pg_cron` schedules `dhairya-expire-ambulance-requests` & `dhairya-deliver-booking-notifications`), plus `@workspace/shared` schema/test updates (`packages/shared/src/schemas/admin.ts`, `packages/shared/src/schemas/booking-v2.ts`, `packages/shared/src/types/database.types.ts`). Verified via full `pnpm backend:verify` (18 integration files / 80 steps passed, 0 failed; 29 Deno unit tests passed; 12 `@workspace/shared` test files / 103 tests passed), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all 0 errors, with `intake_mode` restored to `'legacy'`).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 16](phase-16.md) only after all three items pass.
