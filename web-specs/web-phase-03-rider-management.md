# Web Phase 3 Specification — Rider (Driver) Management

> **Phase:** W03 of W11 (web track)  
> **Status:** Ready for Implementation  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Changed By:** `web-specs/decisions/W-002-rider-applications-mobile-only.md` (no website application form); `web-specs/decisions/W-003-ambulance-v2-web-plan.md` (V2 additions move to W11)  
> **Depends On:** W02 complete; Backend Phase 4 (`specs/phase-04-rider-management.md`); `docs/decisions/004`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-03.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

> **Ambulance V2 note (2026-12-17):** W03 is built on today's (legacy) backend and stays valid. The "dispatch eligibility (6 checks)" and "online status" are legacy concepts: in V2 eligibility is city membership + approved vehicle/photos + positive rate + `requests_enabled` + calendar + dues gate. Service city, ambulance, facilities, display photos, rate and per-item review are added in **W11**, which extends these same pages.

---

## 1. Objective

1. ~~Public rider application on the website~~ — **dropped** by W-ADR-002: riders apply in the mobile app only.
2. **Admin Rider Approvals** on real data: review every application (all statuses and sources), view and verify KYC documents, approve or reject.
3. **Admin Riders** list and detail on real data: approval status, online status, dispatch eligibility (6 checks), dues summary, suspend / reactivate.

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- Document **upload** is a mobile-app feature (it needs a signed-in rider; the bucket path is `{auth.uid()}/…`). The website only **views** documents (admins) and does not upload them.
- Commission dues **actions** (record settlement) are W04; W03 only displays dues.

---

## 3. Scope

### 3.1 In Scope

| #   | Area               | Page / file                                                                                                     | Backend used                                                                                                                        | Mock replaced                          |
| :-- | :----------------- | :-------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------- |
| 1   | ~~Public application~~ (dropped, W-ADR-002) | **(new)** `app/(public)/become-rider/page.tsx` + **(new)** `components/become-rider/rider-application-form.tsx` | Edge Function `public-rider-application` (Turnstile + rate limit)                                                                   | —                                      |
| 2   | ~~Entry points~~ (dropped, W-ADR-002) | header/footer nav in `lib/site-content.ts`, home CTA if present                                                 | —                                                                                                                                   | —                                      |
| 3   | Rider Approvals    | `app/(admin)/admin/rider-approvals/page.tsx`, `components/admin/rider-approvals/*`                              | `rider_applications`, `riders`, `rider_documents` (admin `SELECT`), `admin_review_rider_application`, `admin_verify_rider_document` | `lib/admin-rider-approvals-content.ts` |
| 4   | Document viewer    | `components/admin/rider-approvals/document-viewer.tsx`                                                          | Storage `rider-documents` → `createSignedUrl` (admin read policy)                                                                   | mock images                            |
| 5   | Riders list        | `app/(admin)/admin/riders/page.tsx`, `components/admin/riders/riders-table.tsx`, `riders-workspace.tsx`         | `riders` + `profiles`, `rider_locations.updated_at`                                                                                 | `lib/admin-riders-content.ts`          |
| 6   | Rider detail       | `app/(admin)/admin/riders/[id]/page.tsx`, `components/admin/riders/*`                                           | `get_rider_eligibility_status(p_rider_id)`, `admin_set_rider_status`                                                                | `lib/admin-riders-content.ts`          |
| 7   | Sidebar badge      | `components/admin/admin-sidebar.tsx` ("Rider Approvals" badge, currently hard-coded `12`)                       | count of `rider_applications` where `status = 'pending'`                                                                            | hard-coded badge                       |

### 3.2 Explicit Out of Scope

- Document upload and in-app application (`rider-apply`) → mobile app.
- Commission settlement recording and ledger → **W04**.
- Ride history, live location, ratings on rider detail → **W05 / W06** (keep those tabs on mock or hidden).

---

## 4. Detailed Requirements

### 4.1 Public Rider Application (`/become-rider`) — DROPPED

> Not built: see `web-specs/decisions/W-002-rider-applications-mobile-only.md`. Kept below for reference only.


- Fields exactly as `publicRiderApplicationSchema` (`packages/shared/src/schemas/rider.ts`): `full_name`, `phone` (Indian mobile, normalized), optional `email`, `city_area`, `vehicle_number`, `vehicle_type` (`RIDER_VEHICLE_TYPES`), `driving_license_number`, optional `experience_years` (0–60), optional `notes` (≤ 500).
- Turnstile widget from W01 (`components/turnstile-widget.tsx`); submit disabled until a token exists.
- Submit → `callEdgeFunction('public-rider-application', { body, turnstileToken })`. Success (HTTP 201): show the `application_id` short code and "We will call you within 2 working days" (copy to confirm with NGO). Explain next steps: install the app, sign in with the same phone, upload documents.
- Errors: `RATE_LIMIT_EXCEEDED`, `TURNSTILE_FAILED`, `CONFLICT` (already pending for this phone → "You already applied. We will contact you soon."), `VALIDATION_ERROR` (map `details` to fields).
- **SEO** (mandatory `seo` skill): `metadata` title/description/canonical, one `h1`, semantic form labels, `JobPosting`-style structured data is **not** required; use `WebPage` + `BreadcrumbList`. Add to `app/sitemap` if one exists.

### 4.2 Rider Approvals (`/admin/rider-approvals`)

- Queue (`pending-queue.tsx`): all `rider_applications` with a status filter (default **Pending**, oldest first; other statuses newest first, W-ADR-002); show `source` (`public_web` / `mobile_app`) and whether a linked account (`user_id`) exists.
- Detail: application fields, linked `riders` row (if any), and its `rider_documents` (6 types, `rider_document_type` enum) with `verification_status`.
- Document viewer: `supabase.storage.from('rider-documents').createSignedUrl(storage_path, 300)` on the **server**; render images inline, PDFs in a new tab. Never make the bucket public.
- Verify / reject a document → Server Action → `requireAdmin()` → `rpc('admin_verify_rider_document', { p_document_id, p_status, p_reason })` (`adminVerifyRiderDocumentSchema`; reason required on reject).
- Approve / reject application → `rpc('admin_review_rider_application', { p_application_id, p_decision, p_reason, p_linked_user_id })` (`adminReviewRiderApplicationSchema`).
  - A **public_web** application has no `user_id`. Per W-ADR-002 no linking UI is built: Approve is disabled with a hint that the person must apply from the app; Reject still works.
  - Show the `verification-checklist.tsx` state from real documents; warn (not block) if any document is not `verified`.
- After each action, refresh the server data (`revalidatePath`).

### 4.3 Riders List & Detail

- List: rider name/phone (from `profiles`), `vehicle_number`, `vehicle_type`, `approval_status`, `is_online`, `is_dues_blocked`, `unpaid_cash_rides_count`, location freshness. Filters: approval status, online, dues-blocked. Server-side pagination.
- Detail header: profile + vehicle; eligibility panel from `get_rider_eligibility_status(p_rider_id)` (validated with `riderEligibilityStatusSchema`) showing each of the 6 checks as pass/fail and `dues_summary`.
- Suspend / Reactivate → `rpc('admin_set_rider_status', { p_rider_id, p_approval_status, p_reason })` (`adminSetRiderStatusSchema`; reason required for suspend).
- Money shown from paise with the existing `components/admin/format.ts` helpers (₹, Indian grouping).

---

## 5. Reuse

| Need       | Use                                                                                                                                                                                       |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation | `publicRiderApplicationSchema`, `adminReviewRiderApplicationSchema`, `adminVerifyRiderDocumentSchema`, `adminSetRiderStatusSchema`, `riderEligibilityStatusSchema`, `RIDER_VEHICLE_TYPES` |
| Helpers    | W01 `callEdgeFunction`, `parseRpcError`, `getErrorMessage`, `TurnstileWidget`; W02 `requireAdmin()`                                                                                       |
| UI         | existing `components/admin/rider-approvals/*`, `components/admin/riders/*`, `admin-table-card.tsx`, `tone-pill.tsx`                                                                       |

---

## 6. Security

- Signed document URLs are created on the server, expire in ≤ 5 minutes, and are never stored.
- Admin actions always go through `requireAdmin()` + RPC; the RPCs write `audit_logs` themselves.
- The public form sends no auth header; identity is never trusted from the form.

---

## 7. Error & Edge Cases

| Case                                        | Expected behaviour                                                 |
| :------------------------------------------ | :----------------------------------------------------------------- |
| Same phone applies twice while pending      | `CONFLICT` → friendly "already applied" message                    |
| Turnstile expired before submit             | Widget resets; user asked to retry                                 |
| Public application approved with no account | Approve disabled until linked to a `profiles` row                  |
| Document file missing in storage            | Viewer shows "File not found"; admin can still reject the document |
| Two admins act on the same application      | Second action gets `INVALID_STATE_TRANSITION`/`CONFLICT` message   |
| Suspending a rider during an active ride    | Show the backend error/result as-is; no client-side guess          |

---

## 8. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. ~~A visitor can submit `/become-rider`~~ (dropped, W-ADR-002). Rider Approvals lists every application from staging with status filters.
3. An admin can view each document of a mobile-app applicant, verify/reject it, and approve/reject the application; status changes persist.
4. Riders list/detail show real riders; eligibility checks match `get_rider_eligibility_status`; suspend/reactivate works.
5. Sidebar badge shows the real pending count.
6. `lib/admin-rider-approvals-content.ts` and `lib/admin-riders-content.ts` are deleted (or reduced to static labels only) with no remaining data imports.
7. ~~Lighthouse SEO for `/become-rider`~~ (dropped, W-ADR-002).

---

## 9. Backend Gaps (raise with Abu)

- There is no RPC to search `profiles` by phone for linking a public application; admin `SELECT` on `profiles` covers it, but confirm Abu is fine with a direct read.
- Confirm the approval message copy and the expected callback time with the NGO.
