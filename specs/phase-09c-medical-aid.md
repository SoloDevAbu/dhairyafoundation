# Phase 09c Specification · Medical Aid Applications

> **Status:** Superseded by [phase B03](phase-B03-medical-aid.md). Kept as history ([ADR-015](../docs/decisions/015-medical-aid-applications.md))
> **Owner:** Raj (draft) · Reviewer: Abu
> **Tasks:** [tasks/phase-09c.md](../tasks/phase-09c.md)
> **Web counterpart:** [W09](../web-specs/web-phase-09-medical-aid-and-camps.md)

## 1. Scope

The backend for the public medical aid form and the admin review of each case. Out of scope: camps, the hospital directory, disbursement reports, applicant tracking, SMS, and the mobile app.

## 2. Database

### Enum `aid_application_status`
`new`, `under_verification`, `committee_review`, `approved`, `partially_approved`, `rejected`, `paid`, `closed`

### Table `medical_aid_applications`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `reference` | text unique | `AID-YYYY-NNNN`, taken from a sequence |
| `user_id` | uuid → profiles, null | set when the applicant is signed in |
| `source` | text | `website` / `phone` / `referral` / `walk_in` |
| `applicant_name`, `relation`, `phone`, `alt_phone`, `email`, `city`, `address` | text | step 1 of the form |
| `patient_name`, `patient_age`, `patient_gender`, `diagnosis`, `admission_status` | | step 2 (`admission_status`: `admitted` / `scheduled`) |
| `hospital_name`, `hospital_city`, `treating_doctor`, `estimated_cost_paise` | | step 3 |
| `monthly_income_paise`, `family_members`, `amount_requested_paise`, `other_support` | | step 4 |
| `urgency` | blood_request_urgency | default from `admission_status` |
| `status` | aid_application_status | default `new` |
| `verifier_id` | uuid → profiles | the first admin who starts verification |
| `checklist` | jsonb | `{ key: { done, by, at } }` |
| `approved_amount_paise`, `decision_notes`, `decided_by`, `decided_at` | | committee decision |
| `paid_amount_paise`, `payment_reference`, `paid_on`, `paid_by` | | payment to the hospital |
| `admin_notes`, `created_at`, `updated_at` | | |

Checks:
- `amount_requested_paise` ≤ `estimated_cost_paise`.
- `approved_amount_paise` ≤ `amount_requested_paise`.
- `paid_amount_paise` ≤ `approved_amount_paise`.

### Table `medical_aid_documents`
`id`, `application_id` (cascade), `kind` (`cost_estimate` / `medical_report` / `id_income_proof`), `storage_path` (unique), `file_name`, `mime_type`, `size_bytes`, `status` (`pending` / `verified` / `rejected`), `reviewed_by`, `reviewed_at`, `created_at`.

### Checklist keys
`identity`, `admission`, `cost_estimate`, `income`, `hospital_account`, `no_duplicate`

### RLS
- Both tables have RLS on.
- Select: an admin, or the applicant (`user_id = auth.uid()`).
- No insert, update or delete policies: every write goes through an RPC or the Edge Function.

### Storage
- Private bucket `medical-aid-documents`: 5 MB per file; `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.
- Only admins may select.
- Path: `{application_id}/{kind}/{n}-{safe-file-name}`.

## 3. RPCs (all `SECURITY DEFINER`, with an audit log entry)

| RPC | Who | What |
|---|---|---|
| `create_medical_aid_application(p_application jsonb, p_documents jsonb)` | service role only | inserts the application and its documents in one transaction, then returns `{ id, reference, status }` |
| `admin_update_aid_application_status(p_id, p_status, p_notes)` | admin | allowed moves: `new → under_verification → committee_review`, or any non-final status → `closed` (a note is required); moving to `under_verification` sets `verifier_id` |
| `admin_set_aid_checklist_item(p_id, p_key, p_done)` | admin | only while the status is `new` / `under_verification` / `committee_review` |
| `admin_review_aid_document(p_document_id, p_status)` | admin | marks the document `verified` / `rejected` / `pending` |
| `admin_record_aid_decision(p_id, p_decision, p_approved_amount_paise, p_notes)` | admin | only from `committee_review`; `approved` / `partially_approved` need an amount > 0 and ≤ the requested amount; `rejected` needs notes |
| `admin_record_aid_payment(p_id, p_amount_paise, p_reference, p_paid_on)` | admin | only from `approved` / `partially_approved`; the amount must be ≤ the approved amount; moves the case to `paid` |

Errors use the existing `[CODE] message` format: `VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`, `INVALID_STATE_TRANSITION`.

## 4. Edge Function `public-aid-application`

- **Request:** `POST`, `multipart/form-data`.
  - Field `payload`: JSON matching `publicMedicalAidApplicationSchema` (snake_case, amounts in rupees).
  - Files: `cost_estimate` (exactly 1), `medical_reports` (1–5), `id_income_proof` (1–5).
- **Checks:**
  - Turnstile.
  - Rate limits: 3 per hour per IP, 2 per day per phone.
  - Each file at most 5 MB and of an allowed type; at most 11 files in total.
- **Response:** `201 { application_id, reference, status }`.
- **Errors:** `TURNSTILE_FAILED`, `RATE_LIMIT_EXCEEDED`, `VALIDATION_ERROR` (with `field_errors`), `INTERNAL_ERROR`.

## 5. Verification

- The migration applies cleanly on local Supabase.
- SQL checks on local:
  - Anonymous and non-admin users can't call the admin RPCs.
  - Invalid status moves fail.
  - Amount limits are enforced.
  - Every action writes an audit row.
- End-to-end on local: website form → Edge Function → the case appears in admin → checklist → decision → payment.
- Before hosted: Abu runs `pnpm backend:verify` and adds integration tests in `supabase/tests/integration/medical_aid.test.ts`.
