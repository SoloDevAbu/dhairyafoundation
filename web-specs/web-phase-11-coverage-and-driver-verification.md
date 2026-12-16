# Web Phase 11 Specification — Service Coverage & Driver Verification (V2, Admin)

> **Phase:** W11 of W11 (web track) — runs **before** the V2 W05  
> **Status:** **Blocked — waiting for backend Phases 12, 13 and 19.1 on staging**  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Created By:** `web-specs/decisions/W-003-ambulance-v2-web-plan.md`  
> **Depends On:** W03 (legacy rider pages to extend); backend `specs/phase-12-service-locations-and-ambulance-profiles.md`, `specs/phase-13-driver-registration-and-verification.md`, `specs/phase-19-admin-operations-and-hardening.md` §19.1, `specs/phase-21-driver-mobile-and-admin-dashboard.md` §21.3; `docs/admin-operations.md`; `docs/driver-registration-and-booking-flow.md`  
> **Task Checklist:** `web-tasks/web-phase-11.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

---

## 1. Objective

Covers requirement **A1**: admins verify documents, photos and capabilities, approve or reject with reasons, and manage drivers, vehicles and service coverage.

1. **Service cities**: list, create, activate/deactivate, boundary preview, affected-driver preview (`admin_manage_service_city`).
2. **Facility catalogue**: codes and labels, active flag (`admin_manage_facility`).
3. **V2 driver application review**: extend the W03 Rider Approvals review page with the new evidence and per-item decisions (`admin_review_driver`).
4. **Drivers & fleet**: extend W03 Riders list/detail with city, ambulance, category, verified facilities, rate, `requests_enabled`, calendar summary and eligibility block reasons.

---

## 2. Hard Boundaries

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`. **Forbidden:** `supabase/**`, `apps/mobile/**`, backend docs/specs/tasks, `packages/shared/**` (import only).
- Drivers apply and upload in the **mobile app only** (W-ADR-002). The web never uploads.
- Keep **KYC documents** (private `rider-documents`) and **display photos** (separate private bucket, short-lived signed URLs) visibly separate. Never show a KYC scan as a display image.
- Boundary editing: show/import GeoJSON; no paid map keys. Map preview optional (keyless OpenStreetMap, after approval).

---

## 3. Scope

| #   | Area                 | Page / file                                                         | Backend used                                                     |
| :-- | :------------------- | :------------------------------------------------------------------ | :--------------------------------------------------------------- |
| 1   | Sidebar              | "Coverage" group → Service Cities, Facilities                      | —                                                                |
| 2   | Service cities       | **(new)** `app/(admin)/admin/service-cities/page.tsx` (+ `[id]`)    | `service_cities`, `driver_service_locations`, `admin_manage_service_city` |
| 3   | Facilities           | **(new)** `app/(admin)/admin/facilities/page.tsx`                   | `ambulance_facilities`, `admin_manage_facility`                  |
| 4   | Application review   | extend `app/(admin)/admin/rider-approvals/[id]`                    | `rider_applications`, `rider_documents` (5 types: licence, Aadhaar, RC, insurance, permit), `ambulances`, `ambulance_photos`, approved portrait, facility assignments, `admin_review_driver(application_id, decisions, reason)` |
| 5   | Drivers & fleet      | extend `app/(admin)/admin/riders` list + detail                    | `riders` (`rate_paise_per_km`, `requests_enabled`), `ambulances`, `driver_service_locations`, calendar summary |
| 6   | Suspend / restore    | existing `admin_set_rider_status` dialog                            | show impact: open responses invalidated, upcoming bookings flagged |

---

## 4. Detailed Requirements

- **Review checklist** per application: each document (status, reason), ownership, vehicle number, service city, category (Basic / Medium / Advanced), each declared facility (verify individually), driver portrait, ambulance photo, positive rate. Approve only when every item is verified; reject with specific reasons per item. Resubmissions show earlier decisions.
- **Card preview**: render the comparison card exactly as users will see it (name, both approved photos, category, verified facilities, rate) so the admin approves what users see. No contact or documents on it.
- **Eligibility reasons** on driver detail: dues block, no working hours, suspended, inactive city, requests disabled, unapproved vehicle/photos.
- **City changes**: before deactivating a city, preview affected drivers and open requests; historical records keep references.
- Money shown in ₹/km; stored in paise. Category alone never implies equipment.

---

## 5. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. Review, reject with reasons, resubmit (from mobile), approve — audit actor visible.
3. Suspend and restore a driver; upcoming bookings appear as flagged in W05.
4. KYC scans never appear on the card preview; signed URLs expire.
5. Non-admin direct navigation denied on every new page.

---

## 6. Backend Gaps (raise with Abu)

- Shape of `decisions` in `admin_review_driver` (per-document vs per-item) and how display-photo approval is recorded.
- Calendar summary read for admins (no admin variant of `get_driver_calendar` listed).
- Boundary input format for `admin_manage_service_city` (GeoJSON polygon?).
