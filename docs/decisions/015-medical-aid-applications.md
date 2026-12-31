# ADR-015 · Medical aid applications backend

**Status:** Superseded (2026-12-29) by [B03](B03-medical-aid.md). The draft migration was never pushed to hosted and has been removed; the web screens use the B03 API.
**Spec:** [Phase 09c](../../specs/phase-09c-medical-aid.md) · **Tasks:** [tasks/phase-09c.md](../../tasks/phase-09c.md) · **Web:** [W09](../../web-specs/web-phase-09-medical-aid-and-camps.md)

## Context

The website has a 6-step medical aid form (`/medical-help`) and admin screens: the applications queue, the case review and the pipeline. All of them run on mock data. The backend has no tables, storage or functions for medical aid. Medical aid is **website only** (W-ADR-004).

## Decision

1. **One table per concept.**
   - `medical_aid_applications`: one row per application, with a readable reference such as `AID-2026-0001`.
   - `medical_aid_documents`: one row per uploaded file.
   - All amounts are stored in **paise** (`bigint`), like every other money column.
2. **Documents live in a private bucket** called `medical-aid-documents`.
   - Limits: 5 MB per file; PDF, JPEG, PNG or WebP.
   - Only admins can read the files, through short-lived signed URLs.
   - Nobody uploads from the browser directly.
3. **Public submission goes through an Edge Function**, `public-aid-application`, as `multipart/form-data`.
   - Checks: Turnstile, a rate limit per IP and per phone, and validation of every field and file.
   - The function uploads the files with the service role, then calls one atomic RPC, `create_medical_aid_application`, which inserts the application and its document rows together.
   - If the RPC fails, the uploaded files are deleted.
   - A signed-in visitor's account is linked through `user_id`.
4. **Status flow** (validated in the database):
   - `new` → `under_verification` → `committee_review` → `approved` / `partially_approved` / `rejected` → `paid` → `closed`.
   - `rejected` and `closed` are final.
   - A case can be closed from any non-final status, with a note.
5. **Admin actions are `SECURITY DEFINER` RPCs.** Each one checks the admin and writes to `audit_logs`. The case timeline is read from `audit_logs`.
   - `admin_update_aid_application_status`: moves the case along, and claims the verifier.
   - `admin_set_aid_checklist_item`: ticks the verification checklist, recording who ticked it and when.
   - `admin_review_aid_document`: marks a document verified or rejected.
   - `admin_record_aid_decision`: the committee decision and the sanctioned amount. The amount can't be more than requested, and is only allowed once the checklist is complete.
   - `admin_record_aid_payment`: records payment **to the hospital only**, with an amount and a bank reference. The amount can't be more than the sanctioned amount.
6. **Duplicates:** the admin case screen flags other applications with the same phone number or the same patient name and age. The flag is a warning only; nothing is blocked.
7. **Urgency** uses the existing `blood_request_urgency` values (`normal` / `urgent` / `critical`).
   - Default: `urgent` when the patient is already admitted, otherwise `normal`.
   - Admins can change it.

## Consequences

- The applications queue, the case review, the pipeline counts and the public form all use real data.
- Out of scope, still on mock data: **disbursements and aid reports** (they can read the paid rows later), application tracking for applicants, the admin "manual entry" form, and the mobile app (website only).
- No SMS or email to applicants yet. The NGO calls the applicant.
- Abu must review it, then run `pnpm backend:verify` and push the migration to the hosted database.
