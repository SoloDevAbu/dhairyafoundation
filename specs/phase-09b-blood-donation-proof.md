# Phase 09b · Blood donation photo proof

**Proposed.** Extends [Phase 09](phase-09-blood-donation-and-notifications.md). Decision: [ADR-013](../docs/decisions/013-blood-donation-proof.md). [Task tracker](../tasks/phase-09b.md). Web and app screens: [W07b](../web-specs/web-phase-07b-blood-donation-proof.md).

Backend only. Limit implementation to Supabase, shared contracts, backend scripts and documentation. Freeze apps and UI (freeze rule).

## Goal

A blood request can be closed as `fulfilled` only after a donation photo is uploaded and verified. Each donation is recorded, and a linked donor's cooldown updates automatically.

## Data

| Object | Columns / rules |
|---|---|
| `blood_request_donations` (new) | `id`, `request_id` FK → `blood_requests` (restrict delete), `donor_user_id` nullable FK → `profiles`, `donor_name`, `donor_phone` (E.164, nullable), `units` (1–10), `donated_on` (date, not in the future), `photo_path` (unique, private bucket), `photo_consent` (must be true), `uploaded_by` FK → `profiles`, `uploader_role` (`requester` / `donor` / `admin`), `review_status` enum `pending` / `verified` / `rejected`, `reviewed_by`, `reviewed_at`, `rejection_reason`, timestamps |
| Indexes | `(request_id, review_status)`, `(donor_user_id, donated_on desc)` |
| Bucket `blood-donation-proofs` | Private. JPEG / PNG / WebP, max 5 MB. Path `{request_id}/{uuid}.{ext}` |
| `blood_requests` | No new status. `fulfilled` requires ≥ 1 verified donation (or the unit rule from ADR-013 Q1) |

RLS on the new table: uploader reads own rows; requester (`blood_requests.user_id`) reads rows of own request; admins read all. No direct client insert/update — RPCs only. Storage: owner may upload only to a path of a request they may upload for; admins read; nobody else.

## Interfaces

| Caller | Operation | Result |
|---|---|---|
| Signed-in requester or donor | `submit_blood_donation_proof(p_request_id, p_donor_name, p_donor_phone, p_units, p_donated_on, p_photo_path, p_photo_consent)` | Donation ID, `pending`. Rejects closed requests and unrelated users (`FORBIDDEN`) |
| Admin | same via `admin_submit_blood_donation_proof(...)` with `p_donor_user_id?` | For guest requests / phone cases. Audited |
| Admin | `admin_review_blood_donation(p_donation_id, p_status, p_reason)` | `verified` / `rejected`. On verify with a linked donor, set `blood_donors.last_donated_on = donated_on` if newer. Audited |
| Admin | `admin_update_blood_request(..., 'fulfilled', ...)` (changed) | New error `DONATION_PROOF_REQUIRED` (409) when no verified donation exists |
| Owner / donor / admin | `list_blood_request_donations(p_request_id)` | Rows the caller may see, without other donors' phone numbers for non-admins |
| Optional (ADR-013 Q2) | Edge `public-blood-donation-proof` (Turnstile + rate limit + request ID + phone) | Guest upload path |

Shared: add Zod schemas (`bloodDonationProofSchema`, `adminReviewBloodDonationSchema`), the enum, `BLOOD_DONATION_PHOTO_UPLOAD` limits and the new error code to `packages/shared`; regenerate types.

## Acceptance scenarios

- Requester uploads a photo → `pending`; an unrelated user gets `FORBIDDEN`; a guest without account cannot call the RPC.
- Admin cannot mark `fulfilled` before verification (`DONATION_PROOF_REQUIRED`); can after verifying one donation.
- Verifying a linked donor's donation updates `last_donated_on`; the donor then drops out of alert matching for 90 days.
- Rejected proof keeps the request open; a new upload is allowed.
- Photos are unreadable to anon and other users; signed URLs expire.
- Cancel / expire still work without proof. Existing Phase 09 tests stay green.

## Docs to update when implemented

`docs/database-design.md` (table, bucket, RLS), `docs/api-contracts.md` (RPCs, error code), `docs/architecture.md` (§ storage list).
