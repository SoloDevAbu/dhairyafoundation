# Web Phase 9 Specification — Medical Aid, Camps & Hospital Directory

> **Phase:** W09 of W11 (web track)  
> **Status:** **Draft — blocked: needs a new backend phase and ADR**  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W08; a new backend ADR + phase (not planned yet in `specs/`); `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-09.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)** — the backend part is Abu's

---

> **Update (2026-12-17):** the **medical aid** part now has a draft backend, [ADR-015](../docs/decisions/015-medical-aid-applications.md) / [Phase 09c](../specs/phase-09c-medical-aid.md), built and tested on **local Supabase only**. The website is connected to it:
>
> - `/medical-help` submits to `public-aid-application`.
> - Admin Aid Applications and the case review read real data and act through RPCs.
>
> Still waiting on Abu's review and the push to hosted. Camps, the hospital directory, disbursements and aid reports remain blocked.

## 1. Why This Phase Is Blocked

The website and admin portal already contain complete UIs for **medical financial aid**, **blood donation camps/events** and a **hospital directory**, but the backend docs (`docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`) have **no tables, RPCs or Edge Functions** for them. A new ADR and backend phase are needed first. This draft lists what the UI needs so Abu can design it.

---

## 2. Screens Without a Backend

| Area                 | Existing page / components                                                                                                                              | Mock file                                  |
| :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------- |
| Public medical help  | `app/(public)/medical-help/page.tsx`, `components/medical-help/*`                                                                                       | `lib/medical-help-content.ts`              |
| Aid applications     | `app/(admin)/admin/aid-applications/page.tsx`, `components/admin/aid-applications/*`                                                                    | `lib/admin-aid-applications-content.ts`    |
| Aid case detail      | `app/(admin)/admin/aid-applications/[id]/page.tsx`, `components/admin/aid-case/*` (checklist, committee, documents, payment, timeline, duplicate alert) | `lib/admin-aid-case-content.ts`            |
| Disbursements        | `app/(admin)/admin/disbursements/page.tsx`, `components/admin/disbursements/*`                                                                          | `lib/admin-medical-aid-finance-content.ts` |
| Aid reports          | `app/(admin)/admin/aid-reports/page.tsx`, `components/admin/aid-reports/*`                                                                              | `lib/admin-medical-aid-finance-content.ts` |
| Hospital directory   | `app/(admin)/admin/hospital-directory/page.tsx`, `components/admin/hospitals/*`                                                                         | Page removed 2026-12-30 until a backend exists |
| Public camps         | `app/(public)/camps/page.tsx`, `components/camps/*`                                                                                                     | `lib/camps-content.ts`                     |
| Admin camps & events | `app/(admin)/admin/camps/page.tsx`, `components/admin/camps/*`                                                                                          | `lib/admin-camps-content.ts`               |

---

## 3. Backend Needs (input for Abu's ADR)

- **Medical aid:** applications (patient, hospital, admission status, amount requested in paise), documents in a private bucket, review checklist, committee decision, disbursement to hospital (not to the patient), audit logs, duplicate detection. Existing web schema: `packages/shared/src/schemas/medical-aid.ts`.
- **Camps & events:** camps table (kind, name, date, start/end time, venue, city, capacity), public read of upcoming camps, admin CRUD via RPC. Existing web schema: `packages/shared/src/schemas/camp.ts`.
- **Hospital directory:** hospitals (name, address, city, phone, coordinates, partner flag); could also feed blood-request hospital pick lists and ambulance destinations.
- Public submissions follow the same rules as other public forms (Edge Function + Turnstile + rate limit).

---

## 4. Web Work Once Unblocked

Same pattern as W02–W06: data loaders in `apps/web/lib/data/*`, Server Actions with `requireAdmin()`, RPC/EF writes only, mock files removed, SEO for `/medical-help` and `/camps` (`Event` structured data for camps).

---

## 5. Decision Needed

- Abu + NGO: confirm these modules are in v1 scope. If not, hide them from the admin sidebar and public nav in W10 instead of shipping mock data.
