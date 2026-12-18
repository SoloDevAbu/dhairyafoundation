# Web Phase 6 Specification — Fare Disputes, Feedback & Complaints (Admin)

> **Phase:** W06 of W11 (web track)  
> **Status:** Ready for Implementation  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Changed By:** `web-specs/decisions/W-003-ambulance-v2-web-plan.md`  
> **Depends On:** W04 complete (W05 no longer required — it is blocked on V2; link to booking detail once it exists); Backend Phase 8 (`specs/phase-08-fare-accountability-feedback-and-complaints.md`); `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-06.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

> **Ambulance V2 note (2026-12-17):** fare change approval, cash mismatch flags, disputes, complaints and ratings are **kept** in V2 (`docs/pricing-and-fare-policy.md`). Differences to handle: the agreed fare comes from the driver's frozen ₹/km quote (no global rate); V2 online payment happens after completion; complaints link to the booking history (assign owner, record resolution, notify complainant — `docs/admin-operations.md`); ratings also feed the users' comparison cards (completed feedback only). Show fares for both legacy and V2 bookings.

---

## 1. Objective

Give admins the tools to keep fares honest and handle problems reported by users:

1. **Fare Disputes queue** for bookings where the backend flagged a mismatch (`fare_mismatch = true`), with review and resolution through `admin_resolve_fare_dispute`.
2. **Complaints** inbox with status workflow through `admin_update_complaint`.
3. **Ratings & feedback** shown on rider detail and booking detail (`ride_feedback`).

(Users submit feedback, complaints and fare confirmations in the mobile app; the web is admin-only for this phase.)

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- Admins never edit fares directly; they only record a dispute decision and notes.

---

## 3. Scope

### 3.1 In Scope

| #   | Area             | Page / file                                                                                                    | Backend used                                                                      |
| :-- | :--------------- | :------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| 1   | Sidebar          | `components/admin/admin-sidebar.tsx`: "Ambulance" group → Fare Disputes, Complaints                            | counts for badges                                                                 |
| 2   | Fare disputes    | **(new)** `app/(admin)/admin/fare-disputes/page.tsx`, **(new)** `components/admin/fare-disputes/*`             | `bookings` where `fare_mismatch = true`, `fare_change_requests`, `booking_events` |
| 3   | Resolve dispute  | dialog                                                                                                         | `admin_resolve_fare_dispute(p_booking_id, p_status, p_notes)`                     |
| 4   | Complaints       | **(new)** `app/(admin)/admin/complaints/page.tsx` (+ detail drawer), **(new)** `components/admin/complaints/*` | `complaints` (admin `SELECT`)                                                     |
| 5   | Update complaint | dialog                                                                                                         | `admin_update_complaint(p_complaint_id, p_status, p_resolution_notes)`            |
| 6   | Ratings          | rider detail (`components/admin/riders/rider-profile-tabs.tsx` → "Ratings" tab), booking detail (W05 page)     | `ride_feedback`                                                                   |

### 3.2 Explicit Out of Scope

- User-side fare confirmation, feedback and complaint forms → mobile app.
- Refunds or fare corrections after resolution (no backend endpoint) → future.

---

## 4. Detailed Requirements

### 4.1 Fare Disputes

- Queue: bookings with `fare_mismatch = true`, grouped by `fare_dispute_status` (`flagged`, `under_review`, `resolved`), oldest flagged first.
- Each row shows `estimated_fare_paise`, `agreed_fare_paise`, `rider_reported_fare_paise`, `user_confirmed_fare_paise`, the difference, `payment_method`, rider, user, and a link to the W05 booking detail.
- Detail shows approved/rejected `fare_change_requests` with reasons, and relevant `booking_events`.
- Actions: **Start review** (`under_review`) and **Resolve** (`resolved`, notes required) → `requireAdmin()` → `rpc('admin_resolve_fare_dispute', …)` validated with `adminResolveFareDisputeSchema` (`ADMIN_FARE_DISPUTE_STATUSES`). Resolved disputes cannot be reopened (backend rule): hide actions.

### 4.2 Complaints

- Inbox: `complaints` with category, description preview, reporter, `against_rider_id` (rider name), booking code, status, created time. Filters by status and category.
- Detail drawer: full description, linked booking (W05 link) and rider (W03 link), resolution notes and resolver.
- Status change → `rpc('admin_update_complaint', …)` validated with `adminUpdateComplaintSchema` (`ADMIN_COMPLAINT_STATUSES`); notes required for `resolved` / `dismissed`; closed complaints read-only.

### 4.3 Ratings

- Rider detail: average rating, count, distribution (1–5), latest comments.
- Booking detail: the single rating/comment for that booking, if any.
- Charts reuse `components/admin/charts.tsx` / `breakdown-bars.tsx`.

---

## 5. Reuse

| Need       | Use                                                                                                                                                   |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation | `adminResolveFareDisputeSchema`, `adminUpdateComplaintSchema`, `ADMIN_FARE_DISPUTE_STATUSES`, `ADMIN_COMPLAINT_STATUSES` (`schemas/fare-feedback.ts`) |
| Helpers    | W01 `parseRpcError`, `getErrorMessage`; W02 `requireAdmin()`                                                                                          |
| UI         | `admin-table-card.tsx`, `tone-pill.tsx`, `charts.tsx`, `breakdown-bars.tsx`, `case-actions.tsx`                                                       |

---

## 6. Security

- Complaint text may contain personal data: admin pages only, `noindex`, never in URLs.
- RPCs enforce admin role and write `audit_logs`; Server Actions still call `requireAdmin()`.

---

## 7. Error & Edge Cases

| Case                                | Expected behaviour                                 |
| :---------------------------------- | :------------------------------------------------- |
| Resolve without notes               | Field error before submit                          |
| Two admins resolve the same dispute | Second gets the backend "already resolved" message |
| Complaint with no booking           | Shows "General complaint", no booking link         |
| Rider with no ratings               | "No ratings yet" empty state                       |

---

## 8. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. A mismatched test booking (staging) appears in Fare Disputes; admin can move it to review and resolve it with notes.
3. A test complaint appears in Complaints; admin can move it through statuses; closed ones are read-only.
4. Ratings show on rider and booking detail.
5. Unit tests: fare difference calculation/formatting, allowed actions per status.

---

## 9. Backend Gaps (raise with Abu)

- No endpoint applies a corrected fare or refund after a dispute is resolved; confirm this is intended for v1.
