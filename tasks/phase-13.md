# Phase 13 tasks · Driver registration and verification

**Completed.** Prerequisite — verify [Phase 12](../tasks/phase-12.md) first. Read [the specification](../specs/phase-13-driver-registration-and-verification.md), [agent rules](../AGENTS.md), [architecture](../docs/architecture.md), [database](../docs/database-design.md), [contracts](../docs/api-contracts.md) and [migration roadmap](../docs/migration-roadmap.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI. Consult the repository architecture skill, Supabase and Supabase Postgres best practices.

## Verification after each task

Run the scenario below in the phase integration suite and `pnpm backend:verify` against the intended staging project after each task. Run `pnpm typecheck`, `pnpm lint` and `pnpm build` for affected workspace packages. Regenerate database types through `pnpm db:types` after schema changes. Never reset hosted data.

Work in order. Check off an item only after the scenario and applicable checks pass. Record the environment, command, outcome and redacted evidence against that item. Keep failures open.

- [x] **13.1 Separate private and display uploads**

  Extend private document registration for licence, Aadhaar, RC, permit and insurance. Implement separate versioned display portrait and vehicle uploads with ownership, MIME, size and moderation checks.

  **Verify** — Reject wrong-owner paths, unsupported content and missing required documents. Approved image URLs cannot access KYC objects.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223160008_phase13_private_and_display_uploads.sql` (private `driver-display-media` bucket with owner/admin Storage RLS, `driver_portraits`, `ambulance_photos`, `riders.approved_portrait_id` protected by `guard_rider_protected_columns()`, `register_rider_document()` updated for owned pending `riders` drafts, `register_driver_portrait_upload()`, `register_ambulance_photo_upload()` with versioned history & prior-reference invalidation), `supabase/functions/_shared/media.ts` (multipart + MIME + 5 MB size + magic-byte signature verification), `supabase/functions/upload-driver-photo/index.ts`, `supabase/functions/upload-ambulance-photo/index.ts`, `supabase/config.toml`, and `supabase/tests/unit/media_upload.test.ts`. Verified via `pnpm backend:verify` (`driver_registration_and_verification.test.ts` steps `13.1a`–`13.1b` passed; 28 Deno unit tests passed).

- [x] **13.2 Review applications**

  Bind vehicle, photo IDs, service city, rate and facilities to the application. Implement submit_driver_application and admin_review_driver using existing approval and audit primitives.

  **Verify** — Reject incomplete review, show specific reasons, allow corrected resubmission and preserve prior review events. Self-approval fails.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223160119_phase13_driver_application_and_review.sql` (extended `rider_applications` with `rider_id`, `city_id`, `ambulance_id`, `portrait_asset_id`, `ambulance_photo_id`, `rate_paise_per_km`, `facility_ids`, `document_ids`, `is_v2`, `previous_application_id`, `review_summary`; immutable `driver_application_reviews` table; `submit_driver_application()`, `admin_review_driver()` blocking self-approval and incomplete approvals while preserving multi-round review history + `audit_logs`; `admin_moderate_display_asset()`, `update_driver_service_city()`, and material-change request pause in `register_ambulance()`), plus Phase 13 Zod schemas in `packages/shared/src/schemas/ambulance-v2.ts` and `packages/shared/src/constants/domain.ts`. Verified via `pnpm backend:verify` (`driver_registration_and_verification.test.ts` steps `13.2a`–`13.2b` passed).

- [x] **13.3 Centralize driver eligibility**

  Implement profile and dues checks plus set_request_availability with safe default off. Expose actionable reasons. Leave city-time eligibility gated until Phase 14.

  **Verify** — Pending, suspended, inactive, unverified and dues-blocked drivers cannot enable requests. Revocation disables new invitations without deleting history.

  - **Evidence (2026-12-23 · Hosted dev `noopwaopgqhfbreuooli`, `APP_ENV=staging`):** Added `supabase/migrations/20261223160300_phase13_driver_eligibility_and_availability.sql` (`is_driver_v2_profile_eligible()`, `get_driver_v2_eligibility()`, `set_request_availability()` enforcing active account, approved driver, cash-ride dues cap `COMMISSION_DUES_LIMIT_REACHED`, all 5 KYC docs, approved portrait & primary ambulance + photo, verified facilities, active approved city, and positive rate with `calendar_gated_until_phase_14 = true`, plus `requests_enabled = false` enforcement in `admin_set_rider_status()`, `admin_update_account_status()`, and `admin_verify_rider_document()` without deleting history). Verified via full `pnpm backend:verify` (16 integration files / 74 steps passed, 0 failed; 28 Deno unit tests passed; 12 `@workspace/shared` test files / 101 tests passed), `pnpm --filter @workspace/shared lint`, `pnpm --filter @workspace/shared typecheck`, `pnpm --filter mobile typecheck`, and `pnpm --filter web typecheck` (all 0 errors).

## Exit

Reconcile results with the [acceptance matrix](../docs/requirements-traceability.md). Report changed artifacts, test evidence, remaining risks and recovery status. Proceed to [Phase 14](phase-14.md) only after all three items pass.
