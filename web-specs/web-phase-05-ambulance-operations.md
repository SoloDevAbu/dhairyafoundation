# Web Phase 5 Specification — Ambulance Operations Console (V2, Admin)

> **Phase:** W05 of W11 (web track)  
> **Status:** **Blocked — waiting for backend Phases 15–19 (Ambulance V2) on staging**  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Changed By:** `web-specs/decisions/W-003-ambulance-v2-web-plan.md` (replaces the old dispatch console)  
> **Depends On:** W11 (cities, facilities, V2 drivers); backend `specs/phase-15` … `phase-19`, `specs/phase-21-driver-mobile-and-admin-dashboard.md` §21.3; `docs/admin-operations.md`; `docs/booking-state-machines.md`; `docs/notification-matrix.md`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-05.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

---

## 1. Objective

Booking happens in the mobile app. The web is where NGO admins **watch requests and bookings, follow up, and handle disruptions** — without ever choosing a driver for the user (`docs/admin-operations.md`, ADR-009).

1. **Live requests monitor**: open requests with time since creation, recipients, delivery counts, accepts, rejects and deadline; zero-coverage and failed-delivery follow-up.
2. **Bookings board**: confirmed and live journeys by date, city, driver and status, with scheduled start and expected end.
3. **Request & booking detail**: request → responses → booking event timeline, frozen quote, fare snapshot, schedule revisions.
4. **Admin interventions** (audited, reason required): cancel a booking, record a no-show with contact evidence.
5. **Live journey tracking**: assigned driver location only from `driver_en_route` until a terminal state.

### 1.1 Dropped from the old W05 (W-ADR-003)

- Manual assign / reassign (`admin-assign-rider`) — retired by V2.
- "Online riders" map/table and `no_rider_available` alerts — V2 has no online-radius dispatch.
- Offer waves panel (`booking_offers`, `current_wave`) — legacy only.

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- Admins never change status directly and never select a responding driver. Only the audited admin RPCs below.
- No exact addresses in list views or dashboards; exact pins only on the detail page for authorized admins. No private documents here.
- Map stays optional (keyless `leaflet` + OpenStreetMap only, after approval). No Google Maps key.
- Legacy bookings (old statuses) must still render read-only with their old status labels until the backend retires them.

---

## 3. Scope

| #   | Area              | Page / file                                                         | Backend used (V2, `docs/api-contracts.md`)                                             |
| :-- | :---------------- | :------------------------------------------------------------------ | :------------------------------------------------------------------------------------- |
| 1   | Sidebar           | `components/admin/admin-sidebar.tsx`: "Ambulance" → Requests, Bookings | —                                                                                    |
| 2   | Requests monitor  | **(new)** `app/(admin)/admin/requests/page.tsx`, `components/admin/requests/*` | `admin_list_requests(city_id?, status?, date?)`, Realtime invalidations           |
| 3   | Request detail    | **(new)** `app/(admin)/admin/requests/[id]/page.tsx`                | request, recipients, responses, `booking_events` (admin projection)                    |
| 4   | Bookings board    | **(new)** `app/(admin)/admin/bookings/page.tsx`, `components/admin/bookings/*` | `bookings` admin projection filtered by date / city / driver / status          |
| 5   | Booking detail    | **(new)** `app/(admin)/admin/bookings/[id]/page.tsx`                | `bookings`, `booking_schedule_blocks`, `booking_events`, `fare_change_requests`, `get_live_location(booking_id)` |
| 6   | Cancel            | dialog on booking detail                                            | `cancel_booking(booking_id, reason)`                                                   |
| 7   | No-show           | dialog on booking detail                                            | `admin_record_no_show(booking_id, evidence)`                                           |
| 8   | Dashboard list    | `/admin`: "Requests needing follow-up" (zero coverage, failed delivery, flagged future bookings) | `admin_list_requests`, booking flags                        |

### 3.1 Out of Scope

- Creating requests or bookings from the web (phone-in) — not in V2 contracts.
- Rescheduling for a user — owner-only RPC.
- Fare disputes, complaints, ratings → **W06**. City funnel KPIs and settings → **W08**. Cities, facilities, driver review → **W11**.

---

## 4. Detailed Requirements

### 4.1 Requests Monitor (`/admin/requests`)

- Columns: short request ID, created (IST), pickup city → destination locality (coarse only), status pill, recipients, delivered, accepted, rejected, deadline countdown, booking link.
- Tabs: **Collecting**, **Needs follow-up** (`no_drivers_available`, zero recipients, failed deliveries), **Confirmed**, **Expired / cancelled**. Filter by city and date (Asia/Kolkata buckets).
- Realtime events carry IDs only — refetch the authorized projection on each event and on reconnect.

### 4.2 Bookings Board (`/admin/bookings`)

- Columns: booking code, scheduled start → expected end (IST), city, user, assigned driver, ambulance category, status, payment method, agreed fare.
- Tabs: **Upcoming** (`confirmed`), **Live** (`driver_en_route`, `arrived_at_pickup`, `in_progress`), **Flagged** (late departure, overlap after overrun, driver suspended with upcoming work), **Completed**, **Cancelled / no-show**.
- Legacy bookings appear under a "Legacy" filter with old status labels.

### 4.3 Detail Pages

- Timeline from events: request created → invitations → accept/reject/withdraw → confirmation (selected / not selected) → reschedules (revision) → departure → arrival → transport → terminal.
- Fare panel: driver rate (paise/km), distance, estimate, agreed fare, commission bps snapshot, change requests, reported/confirmed cash amounts, mismatch flag.
- Tracking panel visible only in live states; shows freshness; cleared at terminal states.

### 4.4 Interventions

- **Cancel:** allowed before transport begins (`confirmed`, `driver_en_route`, `arrived_at_pickup`). Reason required. Show that the reserved time is released and both parties are notified.
- **No-show:** only after arrival and scheduled time; requires documented contact attempts. Hide otherwise.
- **Disrupted transfer:** show NGO phone and guidance — "a different driver needs a new user choice"; no reassign button.

---

## 5. Reuse

| Need       | Use                                                                                                          |
| :--------- | :----------------------------------------------------------------------------------------------------------- |
| Validation | V2 schemas from `@workspace/shared` (added in backend Phases 15–19)                                          |
| Enums      | V2 request / response / booking status from generated `Database` types                                       |
| Helpers    | `callEdgeFunction`, `getErrorMessage`, `requireAdmin()`, `ReasonDialog`, `AdminFilterTabs`, `AdminPagination`, `AdminSearch` |
| UI         | `admin-table-card.tsx`, `tone-pill.tsx`, `activity-feed.tsx`, `format.ts`                                     |

---

## 6. Error & Edge Cases

| Case                                   | Expected behaviour                                         |
| :------------------------------------- | :--------------------------------------------------------- |
| `INTAKE_PAUSED` banner from settings    | Show intake mode on both pages; existing bookings still serviceable |
| Booking state changed while dialog open | `INVALID_STATE_TRANSITION` / `STALE_REVISION` → refetch      |
| Realtime drops                          | "Live updates paused" banner, resubscribe, full refetch     |
| Driver suspended with upcoming bookings | Row in **Flagged**; prompt to contact user (no auto-cancel) |
| `FORBIDDEN`                             | Redirect via `requireAdmin()`                               |

---

## 7. Acceptance Criteria (from backend 21.3 / A2)

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. On staging with the Phase 22 fixture (ten Pune drivers), a new request appears within 2 s; counts update as drivers accept/reject.
3. A request with five accepts and one booking shows one confirmation; siblings show `not_selected`.
4. Admin cancel and no-show work with reasons and appear in the timeline; non-admin direct navigation is denied.
5. No exact address, document or location leaks in list views; tracking disappears after completion.
6. Unit tests: tab classification for request and booking statuses, cancel/no-show permission checks, IST date bucketing.

---

## 8. Backend Gaps (raise with Abu)

- Exact admin projections for bookings and request timelines are not named in `docs/api-contracts.md` (only `admin_list_requests`). Confirm before W5.1.
- Delivery health (failed pushes per request) source — table or RPC.
- Whether the legacy `booking_status` enum and V2 states share one column (affects filters).
