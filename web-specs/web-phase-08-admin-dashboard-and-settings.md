# Web Phase 8 Specification — Admin Dashboard, Settings & Audit Logs

> **Phase:** W08 of W11 (web track)  
> **Status:** **Draft — blocked on backend Phase 10** (Admin Analytics, Pricing/Commission Settings & Operations)  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W07 (or W06 if W07 is still blocked); backend Phase 10 spec (not written yet); `docs/api-contracts.md` §5 Phase 10; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-08.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

> Finalise this spec once `specs/phase-10-*.md` exists and its backend is deployed.

> **Ambulance V2 note (2026-12-17, W-ADR-003):** global `per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`, matching radius and offer timeouts apply to **legacy bookings only** — V2 drivers set their own ₹/km rate. Label those fields "Legacy" and do not present them as V2 pricing. Add V2 settings once backend Phase 19 exposes them: **intake mode** (`legacy` / `paused` / `v2`, with a strong confirmation), scheduling defaults (time zone, 30-day horizon, 30-min grid, turnaround, planning speed, earliest departure), request expiry, reminder offsets, rate-limit controls. `commission_rate_bps`, `max_unpaid_cash_rides`, road multiplier, emergency phone and 80G fields stay. Dashboard adds the V2 **city funnel** from Phase 19.2: recipients, accepts, time to first response, confirmations per request (distinct requests as denominator), cancellations, complaints, settlement exceptions, delivery backlog.

---

## 1. Objective

1. Admin **Dashboard** (`/admin`) KPIs (no graphs: removed at the owner's request on 2026-12-27) from `admin_get_dashboard_stats(from_date, to_date)` instead of mock numbers.
2. New **Service Settings** page for pricing and operations: `per_km_rate_paise`, `base_fare_paise`, `minimum_fare_paise`, `road_distance_multiplier`, `commission_rate_bps`, `max_unpaid_cash_rides`, matching radius / offer timeouts, emergency phone, 80G registration details — saved through `admin_update_service_settings(payload)`.
3. New **Audit Logs** page (read-only, `audit_logs` admin `SELECT`).
4. Standard pagination, date-range and filter behaviour across admin lists (`docs/api-contracts.md` §4).

---

## 2. Planned Scope (screens → expected backend)

| Area             | Existing / new page                                                                                                                             | Expected backend                                                 | Mock to replace                  |
| :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------- | :------------------------------- |
| Dashboard        | `app/(admin)/admin/page.tsx`, `components/admin/kpi-card.tsx`, `dashboard-card.tsx`, `activity-feed.tsx`, `status-count-list.tsx` | `admin_get_dashboard_stats`                                      | `lib/admin-dashboard-content.ts` |
| Service Settings | **(new)** `app/(admin)/admin/settings/page.tsx`                                                                                                 | `service_settings` (admin read), `admin_update_service_settings` | —                                |
| Audit Logs       | **(new)** `app/(admin)/admin/audit-logs/page.tsx`                                                                                               | `audit_logs` (admin `SELECT`)                                    | —                                |
| Admin profile    | `app/(admin)/admin/profile/page.tsx`                                                                                                            | done in W02                                                      | —                                |

---

## 3. Known Rules

- Money in paise, commission in basis points (`0..5000`); the UI shows ₹ and % but always sends integers. Reuse `commissionRateBpsSchema` / `paiseSchema` from `@workspace/shared`.
- Changing per-km rate or commission affects **new** bookings only (snapshots on bookings), so the settings page must say this clearly before saving.
- Every settings change is audited by the backend; show the latest change (who/when) on the page.

---

## 4. Acceptance Criteria (draft)

1. Dashboard numbers match the RPC for a chosen date range.
2. Settings save with validation and a confirmation that explains the effect on new bookings.
3. Audit Logs list is paginated and filterable by actor, action and date.

---

## 5. Backend Gaps (raise with Abu before starting)

- Backend Phase 10 spec, tasks and deployment.
- Dashboard tiles for medical aid and camps (present in the mock dashboard) have no backend source until W09.
