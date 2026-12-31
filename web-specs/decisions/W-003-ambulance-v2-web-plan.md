# W-ADR-003: Re-plan the Web Track for Ambulance V2

- **Status:** Accepted
- **Date:** 2026-12-17
- **Deciders:** Raj (web)
- **Trigger:** `origin/main` commit `c70773b` — "docs: define request-based ambulance booking and migration phases 11–22"
- **Changes:** `web-specs/README.md`, W03, W05, W06, W08, W10 specs, `web-tasks/web-phase-05.md`, `web-phase-08.md`, new `web-phase-11` spec and tasks

## Context

The backend team redesigned ambulance booking ("Ambulance V2"). The new source of truth is `docs/product-requirements.md`, `docs/migration-roadmap.md`, `docs/booking-state-machines.md`, the V2 sections of `docs/database-design.md` and `docs/api-contracts.md`, and backend ADRs 006–012.

What changes for the web:

| Old model (Phases 01–10, live today) | V2 (Phases 11–22, design only) |
| :--- | :--- |
| Single city, GPS radius matching, nearest-rider waves | Multi-city. A request goes to **every** eligible driver serving the **pickup city**, with or without GPS |
| First rider to accept gets the booking | Many drivers may accept. **Only the user** picks one driver and a free time |
| Admin can manually assign / reassign a rider | **Admins never choose a driver for the user.** A different driver needs a new user choice |
| Global `per_km_rate_paise`, base and minimum fare | Each driver sets their own ₹/km rate. Quote frozen when the driver accepts |
| Rider "online" status drives eligibility | `requests_enabled` opt-in + weekly hours + exceptions + schedule blocks |
| Statuses `requested → offering → accepted → …` | Request: `collecting / confirmed / expired / no_drivers_available / cancelled`. Booking: `confirmed → driver_en_route → arrived_at_pickup → in_progress → completed`, plus `cancelled`, `no_show` |
| Rider KYC only | Also service city, ambulance (category + verified facilities), approved driver portrait and ambulance photo (separate from KYC), rate, calendar |
| — | Intake gate `legacy → paused → v2` during cutover |

Backend phases 11–19 build V2 and keep the app freeze. **Backend Phase 21.3 ("Deliver the admin console") is the web admin work** — it belongs to the web track. Phase 22 is the cutover.

## Decision

1. **Keep what is not ambulance dispatch.** W02 (auth), W04 (donations, rider dues and settlements), W06 (fare disputes, complaints, ratings), W07 (blood, enquiries) and W09 stay as planned. The commission ledger, dues cap and settlements are retained in V2.
2. **Do not build legacy manual dispatch.** W05 tasks for assign/reassign, "online riders" and `no_rider_available` alerts are dropped. `admin-assign-rider` and the wave/offer endpoints retire at cutover (`docs/api-contracts.md` "Dispatch compatibility"); building UI for them now is throwaway.
3. **W05 is rewritten as "Ambulance Operations (V2)"**: request funnel monitor, booking board with scheduled times, request/response/booking timelines, admin cancel with reason, no-show with evidence, live journey tracking only from `driver_en_route` until a terminal state. Blocked until backend Phases 15–19 are deployed on staging.
4. **New phase W11 "Service Coverage & Driver Verification (V2)"**: service cities, facility catalogue, V2 driver application review (documents, display photos, ambulance, facilities, rate, city) via `admin_review_driver`, `admin_manage_service_city`, `admin_manage_facility`. Blocked on backend Phases 12, 13 and 19.1. W03 (legacy approvals on today's backend) stays as is; W11 extends those pages rather than duplicating them.
5. **W08 settings split.** Global pricing fields (`per_km_rate_paise`, base, minimum, matching radius, offer timeouts) are labelled "legacy bookings only" and are not offered for V2. V2 settings (intake mode, scheduling defaults, request expiry, reminder offsets, rate limits) are added once backend Phase 19 exposes them. Dashboard adds the V2 city funnel from Phase 19.2.
6. **W10 coordinates with backend Phase 22** and adds a public-copy review: remove "15-Min Emergency Dispatch" / "dispatch an ambulance" wording that promises the old model, and keep the NGO phone (and 108 advice) visible.
7. **Riders still apply in the mobile app only** (W-ADR-002 unchanged; V2 Phase 21.1 confirms this).

## Consequences

- **Positive:** no UI built on endpoints scheduled for removal; the web admin plan maps 1:1 to backend Phase 21.3 and the acceptance matrix rows A1 and A2.
- **Negative:** until V2 ships, staging has no web bookings console. Admins use the mobile/backend tools and the NGO phone during the gap.
- **Follow-up:** when each backend phase lands, re-check the exact RPC names and payloads in `docs/api-contracts.md` before starting the matching web task (same rule as W08.1).
