# Web Phase 7 Specification — Blood Donation & Public Enquiries

> **Phase:** W07 of W11 (web track)  
> **Status:** Implemented — live checks pending (spec finalised 2026-12-15 against the deployed backend Phase 9)  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** Backend Phase 9 (`specs/phase-09-blood-donation-and-notifications.md`, done); `docs/decisions/005`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-07.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**  
> **Order note:** W07 is done before W04–W06 at the owner's request; it needs nothing from them.

> **Follow-up (2026-12-17):** closing a request as Fulfilled will require a verified donation photo — planned in **W07b** (`web-phase-07b-blood-donation-proof.md`) after backend Phase 09b. W07 keeps today's behaviour.

> **Scope note (W-ADR-004, 2026-12-17):** become-a-donor, donor status, donor eligibility and enquiries are **website only**. Request Blood exists on **both** the website (guests allowed) and the mobile app. Open question for Abu: donor emergency alerts must reach donors who don't use the app (SMS/email, not only FCM push).

---

## 1. Objective

Connect the blood-donation side of the website and admin portal to real data:

1. Public **blood request** (`/request-blood`), **donor registration** (`/become-donor`) and **contact** (`/contact`) forms, through Turnstile-protected, rate-limited Edge Functions.
2. Profile **donor status** card for signed-in donors (blood group, availability, 90-day cooldown).
3. Admin **Blood Requests** (status + emergency broadcast), **Donors**, **Donor Applications** (verification queue), **Donor Matching** and **Enquiries** on real data.

---

## 2. Hard Boundaries

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- Public forms never write tables directly: Edge Function + Turnstile + rate limit only.
- Admin writes go through `requireAdmin()` + the Phase 9 RPCs / Edge Function (they write `audit_logs`).

---

## 3. Confirmed Backend Contracts (Phase 9)

| Need                 | Backend                                                                                                                                                     | Payload / schema (`@workspace/shared`)                                                                                                                                                                                       |
| :------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blood request        | EF `public-blood-request` (Turnstile for guests, 5/15 min per IP, 3/h per phone, optional JWT links `user_id`; an active signed-in caller skips Turnstile, 5/h per account: ADR-014, used by the mobile app)                                                         | `publicBloodRequestSchema`: `requester_name`, `requester_phone`, `patient_name`, `blood_group`, `units_required` (1–20), `urgency` (`normal`/`urgent`/`critical`), `hospital_name`, `hospital_address`, `needed_by?` (ISO)   |
| → response           | `201 { blood_request_id, status: 'open', urgency, emergency_broadcast }`                                                                                    | `emergency_broadcast`: `{ broadcasted, reason?, notified_users_count, fcm_sent_count, sms_sent_count, failed_count }`. Auto-broadcast when urgent/critical or needed within 24 h and `auto_broadcast_blood_requests` is on   |
| Donor registration   | EF `public-blood-donor-register` (Turnstile, 10/15 min per IP, 5/h per phone, optional JWT links `user_id`; updates an existing row instead of duplicating) | `publicBloodDonorRegisterSchema`: `full_name`, `phone`, `email?`, `blood_group`, `age?` (18–65), `city_area`, `last_donated_on?` (not future), `is_available`, `notes?` → `{ donor_id, blood_group, is_available, created }` |
| Contact enquiry      | EF `public-contact-enquiry` (Turnstile, 5/15 min per IP)                                                                                                    | `publicContactEnquirySchema`: `full_name`, `phone?`, `email?` (one required), `subject`, `message` (10–2000) → `{ enquiry_id, status, created_at }`                                                                          |
| Admin request status | RPC `admin_update_blood_request(p_request_id, p_status, p_admin_notes)`; terminal states `fulfilled`/`cancelled`/`expired` cannot change                    | `adminUpdateBloodRequestSchema`                                                                                                                                                                                              |
| Admin broadcast      | EF `admin-broadcast-blood-request` (admin JWT; only `open`/`in_progress`; `409 CONFLICT` if already sent unless `force_rebroadcast` + reason)               | `adminBroadcastBloodRequestSchema`: `request_id`, `force_rebroadcast`, `include_general_app_users`, `reason?`                                                                                                                |
| Admin donor search   | RPC `admin_search_blood_donors(p_blood_group, p_city_area, p_only_available, p_only_eligible_cooldown, p_only_verified, p_page, p_page_size)`               | `{ items, pagination }`                                                                                                                                                                                                      |
| Admin donor update   | RPC `admin_update_blood_donor(p_donor_id, p_is_verified, p_is_available, p_last_donated_on, p_notes)`                                                       | `adminUpdateBloodDonorSchema`                                                                                                                                                                                                |
| Admin enquiry status | RPC `admin_update_contact_enquiry(p_enquiry_id, p_status)` (`open`/`responded`/`closed`; closed is final)                                                   | `adminUpdateContactEnquirySchema`                                                                                                                                                                                            |
| Reads                | RLS: `blood_requests` (own or admin), `blood_donors` (own or admin), `contact_enquiries` (admin)                                                            | —                                                                                                                                                                                                                            |

## 4. Decisions Taken While Finalising

1. **Request form fields follow the backend.** "City" and "Area" become one **Hospital address** field; urgency uses the backend values (`normal` → "Planned", `urgent` → "Within 24 hrs", `critical` → "Critical"). The **prescription upload is removed**: the backend has no column or bucket for it. The optional **Needed by** field (`needed_by`) is **not shown** (owner's decision, 2026-12-15): urgency alone decides the emergency alert, and the backend treats a missing `needed_by` as "no deadline".
2. **Consent checkboxes stay client-side only** (not sent; the schemas are `.strict()`).
3. **Donor Applications = verification queue.** It lists `blood_donors` with `is_verified = false`; Verify/Reject call `admin_update_blood_donor` (`is_verified = true`, or `is_available = false` with a note). No new table.
4. **Donor Matching** uses `admin_search_blood_donors` (blood group, area, available, 90-day cooldown, verified). Sending alerts uses the request's broadcast; there is no per-donor SMS from the web.
5. **Sign-up donor steps** stay hidden; signed-in users register through `/become-donor`, which sends their access token so the donor row links to their account.
6. **Admin Enquiries** page added (`/admin/enquiries`): list + status change. It was missing from the draft.
7. **Per-notification delivery status is not shown:** `notifications` RLS lets a user read only their own rows. Admins see `notified_users_count`, `broadcast_sent_at`, and the counts returned by a broadcast they trigger.
8. **Guests can request blood without signing in** (backend design: `public-blood-request` accepts an optional JWT). Speed matters more in an emergency than an account. Protection: Turnstile, rate limits (5 per 15 min per IP, 3 per hour per phone), no URLs or control characters in broadcast text, one alert per request, admin cancel. Known risk: urgent/critical requests are alerted **before** an admin sees them. Kept as is for now; if fake requests appear, switch `service_settings.auto_broadcast_blood_requests` off (admins then send alerts by hand), or ask Abu for "auto-alert only for signed-in requesters".
9. **Request Blood page layout:** one centred column (breadcrumb, heading, form); the "Need Immediate Voice Support?" side card is removed (the helpline stays in the site header and in every error message).
10. **Built with shadcn components** (`AGENTS.md` convention 8): the shadcn registry `form` item is empty (legacy), so forms use the **Field** family (`FieldSet`, `FieldLegend`, `FieldSeparator`, `FieldContent`, `FieldTitle`, choice cards with `RadioGroup`), plus `ToggleGroup` (blood group), `InputGroup` (+91 phone), `Item` (receipt summary) and `Spinner`. `toggle`, `toggle-group` and `spinner` were added with the CLI; their `import { cn } from "cn"` is correct — `cn` is shadcn's own package and is already a `packages/ui` dependency.

## 5. Screens

| Area                     | Page / components                                                                                 | Mock replaced                              |
| :----------------------- | :------------------------------------------------------------------------------------------------ | :----------------------------------------- |
| Blood request form       | `app/(public)/request-blood/page.tsx`, `components/request-blood/blood-request-form.tsx`          | "call us" fallback                         |
| Donor registration       | `app/(public)/become-donor/page.tsx`, `components/become-donor/*`                                 | local-only submit                          |
| Contact form             | `app/(public)/contact/page.tsx`, `components/contact/contact-form.tsx`                            | `mailto:` fallback                         |
| Profile donor card       | `components/profile/donor-status-card.tsx`                                                        | donor parts of `lib/profile-content.ts`    |
| Admin Blood Requests     | `app/(admin)/admin/blood-requests/page.tsx`, `[id]/page.tsx`, `components/admin/blood-requests/*` | `lib/admin-blood-requests-content.ts`      |
| Admin Donors             | `app/(admin)/admin/donors/page.tsx`, `components/admin/donors/*`                                  | `lib/admin-donors-content.ts`              |
| Admin Donor Applications | `app/(admin)/admin/donor-applications/page.tsx`                                                   | `lib/admin-donor-applications-content.ts`  |
| Admin Donor Matching     | `app/(admin)/admin/donor-matching/page.tsx`                                                       | `lib/admin-donor-outreach-content.ts`      |
| Admin Enquiries (new)    | `app/(admin)/admin/enquiries/page.tsx`                                                            | —                                          |
| Dashboard urgent list    | `components/admin/urgent-blood-request-list.tsx`                                                  | dashboard mock part (W08 if it needs KPIs) |

## 6. Error Handling

- `VALIDATION_ERROR` → field errors (client `safeParse` first, so most never reach the server).
- `RATE_LIMIT_EXCEEDED` → "Too many requests, try again in a few minutes" + helpline.
- `TURNSTILE_FAILED` → widget resets; user retries.
- Any failure on the blood request form always shows the 24/7 helpline as a fallback.
- Turnstile tokens are single-use: the widget is re-rendered after every submit attempt.

## 7. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. All three public forms submit to staging and show success, validation and rate-limit messages.
3. An urgent request shows the broadcast result to the requester; admin sees `notified_users_count` and can re-broadcast with a reason.
4. Admin can change request status (terminal states locked), verify donors, search donors, and manage enquiries.
5. The mock files in §5 are removed or reduced to static labels.

## 8. Backend Gaps (raise with Abu)

- Admins cannot read `notifications`, so per-recipient push/SMS delivery cannot be shown. Optional: an admin read policy or RPC for notifications of one blood request.
- No storage for prescriptions / requisition slips on blood requests.

---

## 9. Implementation Notes (2026-12-15)

| Area           | Files                                                                                                                                                                                                                                                                                                                                                           |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared helpers | `lib/api/public-form.ts` (field errors, friendly messages, browser access token), `lib/blood-meta.ts` (labels, tones, emergency rule, 90-day gap)                                                                                                                                                                                                               |
| Public forms   | `components/request-blood/blood-request-form.tsx`, `components/become-donor/donor-registration-form.tsx`, `components/contact/contact-form.tsx`                                                                                                                                                                                                                 |
| Profile        | `lib/profile/donor.ts`, `lib/profile/actions.ts` (`setMyDonorAvailability`), `components/profile/donor-status-card.tsx`, `lib/profile-content.ts`                                                                                                                                                                                                               |
| Admin data     | `lib/admin/blood.ts` (requests, donors, matching, enquiries, badge counts), `lib/admin/blood-actions.ts` (status, broadcast, donor update, enquiry status)                                                                                                                                                                                                      |
| Admin UI       | `components/admin/blood/*`, `components/admin/blood-group-filter.tsx`, `components/admin/urgent-blood-request-list.tsx`, pages under `app/(admin)/admin/{blood-requests,donors,donor-applications,donor-matching,enquiries}`                                                                                                                                    |
| Navigation     | `lib/admin-nav.ts` (Enquiries item, badges), `components/admin/admin-sidebar.tsx` (badge on top-level items), `app/(admin)/layout.tsx`                                                                                                                                                                                                                          |
| Removed mocks  | `lib/admin-blood-requests-content.ts`, `lib/admin-donors-content.ts`, `lib/admin-donor-applications-content.ts`, `lib/admin-donor-outreach-content.ts`, `components/admin/{blood-request,blood-requests,donors,donor-applications,donor-outreach}/`, `components/request-blood/voice-support-card.tsx`, urgent-request mock in `lib/admin-dashboard-content.ts` |
| Tests          | `lib/__tests__/blood-meta.test.ts`, `lib/api/__tests__/public-form.test.ts`                                                                                                                                                                                                                                                                                     |
