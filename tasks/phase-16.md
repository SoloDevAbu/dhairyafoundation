# Phase 16 tasks · Responses and comparison

**Completed.** Prerequisite — verify [Phase 15](../tasks/phase-15.md) first. Read [the specification](../specs/phase-16-driver-responses-and-comparison.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **16.1 Record independent responses**

  Implement accept_request, reject_request and withdraw_response with expiry, eligibility and preview-rate checks. Expire invalid invitations, withdraw revoked interest and close if nobody remains.

  **Verify** — Race five acceptances on one request. All five remain accepted. Rejection never selects a driver. All declines close early. Duplicate actions and late responses are safe.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223180000_phase16_driver_responses_and_invalidation.sql` (`public.accept_request()`, `public.reject_request()`, `public.withdraw_response()`, `private.close_request_if_no_responses_remain()`, `private.invalidate_driver_open_responses()`, automatic eligibility-revocation triggers across `riders`/`profiles`/`ambulances`/`rider_documents`/`driver_portraits`/`ambulance_photos`/`driver_service_locations`/`service_cities`, and updated `claim_due_notification_intents()`). Verified via `pnpm backend:verify` (`driver_responses_and_comparison.test.ts` step `16.1` passed: 5 concurrent `accept_request` calls all stay `accepted` without creating bookings/blocks, `RATE_CHANGED` 409 on stale preview, frozen rate preserved after subsequent `update_driver_rate`, idempotent replay vs `RESPONSE_UNAVAILABLE` on duplicate without key, `reject_request` + `withdraw_response` closing early as `no_drivers_available`, `REQUEST_CLOSED` / `REQUEST_EXPIRED` on late calls).

- [x] **16.2 Build comparison projections**

  Implement get_request_responses and get_ambulance_profile with approved media, verified facilities, aggregate feedback, frozen terms, category filters and stable sorting.

  **Verify** — Five accepting drivers yield five cards. Verify unrated display, signed media, identical distance and ₹3,000 at ₹20/km over 150 km. Later rate changes preserve accepted terms.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223181000_phase16_comparison_projections.sql` (`public.get_request_responses()`, `public.get_ambulance_profile()`, `public.expire_single_ambulance_request()`), `supabase/functions/_shared/display-media.ts`, `supabase/functions/get-request-responses/index.ts`, `supabase/functions/get-ambulance-profile/index.ts`, `supabase/functions/_shared/validation.ts`, `supabase/config.toml` (`verify_jwt = false`), and `@workspace/shared` schemas/tests (`packages/shared/src/schemas/booking-v2.ts`, `packages/shared/src/__tests__/booking-v2-schemas.test.ts`). Verified via `pnpm backend:verify` (`driver_responses_and_comparison.test.ts` step `16.2` passed: 5 cards with signed `driver-display-media` URLs serving HTTP 200, isolated completed-ride rating CTE preventing facility-join multiplication, `null`/`0` unrated cards, ₹3,000 / 300,000 paise over 150,000 m at ₹20/km, category filtering, and `accepted_at`/`fare_asc`/`rating_desc` sorting).

- [x] **16.3 Deliver safe updates**

  Publish owner-scoped change signals, refresh after disconnect and revoke removed cards. Authorize get_available_slots by accepted response and request ownership.

  **Verify** — A withdrawn card disappears and cannot be booked. A stranger cannot read cards, device IDs, exact addresses, calendar details or verification files.

  - **Evidence (2026-12-24 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223182000_phase16_realtime_and_available_slots.sql` (verified RLS isolation on `ambulance_requests` and `driver_responses` before adding both to `supabase_realtime`, `private.format_ts_in_timezone()`, `public.get_available_slots()` returning IST `+05:30` `{ start_at, expected_end_at }` slots, and 100% RLS completeness assertion). Verified via full `pnpm backend:verify` (19 integration test files / 83 steps passed, 0 failed; Deno unit tests and Edge `deno check` passed; `database.types.ts` regenerated), `pnpm --filter @workspace/shared test` (12 files / 103 tests passed), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all 0 errors, with `service_settings.intake_mode` verified restored to `'legacy'`).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 17](phase-17.md) only after all three items pass.
