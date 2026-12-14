# Web Phase 5 Specification — Ambulance Operations Console (Admin)

> **Phase:** W05 of W10 (web track)  
> **Status:** Ready for Implementation  
> **Owner:** Raj (web) · Backend counterpart: Abu  
> **Depends On:** W04 complete; Backend Phases 6–7 (`specs/phase-06-ambulance-booking-and-dispatch.md`, `specs/phase-07-live-location-and-ride-lifecycle.md`); `docs/decisions/003`; `web-specs/decisions/W-001-web-supabase-integration.md`  
> **Task Checklist:** `web-tasks/web-phase-05.md`  
> **Execution Scope:** **WEB ONLY (`apps/web`)**

---

## 1. Objective

Give NGO admins a live operations console for ambulance bookings. Booking itself happens in the mobile app; the web is where admins **watch, step in and fix**:

1. **Live bookings board** updating in real time (Supabase Realtime on `bookings`).
2. **Booking detail** with the full event timeline, fare details, offers, and the assigned rider.
3. **Manual dispatch / reassignment** and **admin cancellation** (the human fallback required by `docs/architecture.md` §5.2).
4. **Live riders view**: who is online, where, and how fresh their location is.

---

## 2. Hard Boundaries & Preservation Rules

- **Allowed:** `apps/web/**`, `web-specs/**`, `web-tasks/**`.
- **Forbidden:** `supabase/**`, `apps/mobile/**`, backend `docs/` `specs/` `tasks/`, `packages/shared/**` (import only).
- Admins never change booking status directly. Only `admin-assign-rider` and `cancel-booking` (Edge Functions → RPCs with the state machine).
- **Map library decision:** the list/table view must work with **no map library**. A map is optional in W05 and may only be added after approval of one keyless option: `leaflet` + `react-leaflet` with OpenStreetMap tiles (no API key, attribution shown). Record the decision in this spec before installing. No Google Maps key in the web app.

---

## 3. Scope

### 3.1 In Scope

| #   | Area              | Page / file                                                                                                          | Backend used                                                                                                                         |
| :-- | :---------------- | :------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Sidebar           | `components/admin/admin-sidebar.tsx`: new "Ambulance" group → Bookings, Live Riders                                  | —                                                                                                                                    |
| 2   | Bookings board    | **(new)** `app/(admin)/admin/bookings/page.tsx`, **(new)** `components/admin/bookings/*`                             | `bookings` (admin `SELECT`), Realtime `postgres_changes` on `bookings`                                                               |
| 3   | Booking detail    | **(new)** `app/(admin)/admin/bookings/[id]/page.tsx`                                                                 | `bookings`, `booking_events`, `booking_offers`, `fare_change_requests`, `get_active_ride_tracking(p_booking_id)`                     |
| 4   | Assign / reassign | dialog on detail + board row action                                                                                  | EF `admin-assign-rider` (`adminAssignRiderSchema`)                                                                                   |
| 5   | Cancel            | dialog on detail                                                                                                     | EF `cancel-booking` (`cancelBookingSchema`)                                                                                          |
| 6   | Live riders       | **(new)** `app/(admin)/admin/live-riders/page.tsx`                                                                   | `riders` + `rider_locations` (admin `SELECT`), Realtime on `rider_locations`, `service_settings.location_stale_seconds` (admin read) |
| 7   | Dashboard tiles   | `components/admin/urgent-blood-request-list.tsx` stays; add "Bookings needing help" list to `/admin` using real data | `bookings` where `status = 'no_rider_available'`                                                                                     |

### 3.2 Explicit Out of Scope

- Creating bookings from the web (phone-in bookings by admins) → future phase, needs backend confirmation.
- Fare disputes and complaints → **W06**.
- Dashboard KPIs and pricing settings → **W08**.
- Historical GPS trails (not stored by design, `docs/decisions/003`).

---

## 4. Detailed Requirements

### 4.1 Bookings Board (`/admin/bookings`)

- Columns: `booking_code`, created time, user name/phone, pickup → destination (short address), `status` (tone pill), assigned rider, `payment_method`, `estimated_fare_paise` / `agreed_fare_paise`, `current_wave`.
- Tabs: **Needs attention** (`no_rider_available`, `requested`/`offering` older than `offer_timeout_seconds × max_offer_waves`), **Active** (`accepted`, `arrived_at_pickup`, `in_progress`), **Completed today**, **Cancelled/expired**.
- Realtime: a Client Component subscribes to `postgres_changes` on `public.bookings` (RLS lets admins receive all rows) and updates rows in place; it unsubscribes on unmount. Initial data comes from the server (no flash of empty state).
- Sound/visual alert (toast) when a booking enters `no_rider_available`.

### 4.2 Booking Detail (`/admin/bookings/[id]`)

- Header: code, status, created/accepted/arrived/started/completed/cancelled timestamps.
- Panels: patient & contact, pickup/destination (with "Open in Google Maps" link using coordinates — a link, not an embedded key), fare (estimate, agreed, rider-reported, user-confirmed, commission, mismatch flag), offers by wave (rider, distance, status, expiry), `booking_events` timeline (actor, from → to, metadata).
- Active rides: `get_active_ride_tracking(p_booking_id)` for the current rider location and freshness; refresh with Realtime on `rider_locations` filtered by `rider_id`.

### 4.3 Assign / Reassign

- Rider picker lists **approved, active, online, not busy, not dues-blocked** riders first (same rules as `is_rider_dispatch_eligible`), sorted by distance from pickup (computed on the server from coordinates; or show "distance unknown"). Non-eligible riders are shown disabled with the reason.
- Reason is required (3–500 chars).
- Submit → Server Action → `requireAdmin()` → `callEdgeFunction('admin-assign-rider', { body: { booking_id, rider_id, reason }, accessToken })`.

### 4.4 Cancel

- Allowed only in states the state machine allows for admins (`docs/database-design.md` §3.5 transition table); hide the button otherwise.
- Reason optional but encouraged; confirm dialog. → `callEdgeFunction('cancel-booking', { body: { booking_id, reason }, accessToken })`.

### 4.5 Live Riders (`/admin/live-riders`)

- Table (always) + optional map (after approval): online riders with last location time, speed, heading, active booking, dues-blocked flag; stale rows (older than the configured stale seconds) greyed.
- Realtime updates on `rider_locations`.

---

## 5. Reuse

| Need        | Use                                                                                                        |
| :---------- | :--------------------------------------------------------------------------------------------------------- |
| Validation  | `adminAssignRiderSchema`, `cancelBookingSchema` (`packages/shared/src/schemas/booking.ts`)                 |
| Status enum | `booking_status`, `offer_status` from `Database` types                                                     |
| Helpers     | W01 `callEdgeFunction`, `getErrorMessage`; W02 `requireAdmin()`                                            |
| UI          | `admin-table-card.tsx`, `tone-pill.tsx`, `tone.ts`, `activity-feed.tsx`, `section-header.tsx`, `format.ts` |

---

## 6. Security

- Patient phone numbers are shown only on the admin detail page, never in URLs or logs.
- Realtime channels are subscribed with the admin's session (RLS applies); no service-role key.
- All mutations go through Edge Functions that re-check admin role and log `audit_logs`.

---

## 7. Error & Edge Cases

| Case                                        | Expected behaviour                                                  |
| :------------------------------------------ | :------------------------------------------------------------------ |
| Rider becomes busy while admin is assigning | `RIDER_ALREADY_BUSY` message; picker refreshes                      |
| Booking already accepted by a rider         | `BOOKING_ALREADY_ASSIGNED` / `INVALID_STATE_TRANSITION` message     |
| Realtime connection drops                   | Banner "Live updates paused", automatic resubscribe, manual refresh |
| Rider location stale                        | Greyed row with "last seen N min ago"                               |
| Cancel on terminal booking                  | Button hidden; backend error shown if raced                         |

---

## 8. Acceptance Criteria

1. `pnpm --filter web typecheck`, `lint`, `test`, `build` pass.
2. On staging, a booking created from the mobile app (or Abu's test script) appears on the board within 2 s without reload, and its status changes live.
3. Admin can assign a rider to a `no_rider_available` booking and reassign an `accepted` one; events appear in the timeline.
4. Admin can cancel an active booking; the board updates.
5. Live Riders shows online riders with correct freshness.
6. Unit tests: board tab classification by status/age, eligible-rider sorting, allowed-cancel state check.

---

## 9. Backend Gaps (raise with Abu)

- No RPC returns "eligible riders for this booking with distance"; W05 computes from `riders` + `rider_locations`. A backend RPC (reusing `is_rider_dispatch_eligible`) would be more accurate.
- `service_settings` operational fields (stale seconds, offer timeout) are admin-readable; confirm admins can `SELECT` the full row.
- Admin phone-in booking creation is not supported by any current endpoint.
