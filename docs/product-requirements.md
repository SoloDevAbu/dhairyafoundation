# Ambulance booking V2 · Product requirements

**Target for Phases 11–22.** The client brief and follow-up decisions define this experience. See the [phase roadmap](migration-roadmap.md) for implementation status and [acceptance matrix](requirements-traceability.md) for coverage.

## User decisions

| ID | Required outcome |
|---|---|
| U1 | Register or sign in by phone OTP, enter pickup and destination, and submit a request without a date or driver. |
| U2 | Reach **all** eligible drivers serving the pickup city. A Pune → Mumbai request goes to eligible Pune drivers even when live tracking is off. |
| U3 | See every still-eligible accepting driver as responses arrive. Compare name, driver photo, ambulance photo, verified status, category, facilities, review count, average rating, ₹/km and estimated total. |
| U4 | Choose the ambulance, then an available date and time. Confirm immediately on successful server validation. Only the chosen driver receives the booking confirmation for this request. |
| U5 | Manage upcoming bookings, receive reminders, follow pickup, pay, rate the trip and report problems. |

## Driver and admin decisions

| ID | Required outcome |
|---|---|
| D1 | Drivers create accounts, submit licence, Aadhaar, RC, insurance and permit, upload both photos, select service city, category and facilities, set a per-km rate and submit for approval. |
| D2 | Approved drivers manage working hours, exceptions and incoming requests independently of live GPS. They can accept, reject or withdraw interest. |
| D3 | The selected driver sees the confirmed journey in a calendar, handles pickup and completion, and sees earnings and commission dues. |
| A1 | Admins verify documents, photos and capabilities, approve or reject with reasons, and manage users, drivers, vehicles and service coverage. |
| A2 | Admins monitor requests, responses, bookings, payments, cancellations and complaints, with audited interventions. |

## Boundaries and defaults

The unit of purchase is a private ambulance journey. No seat sales, prepublished trips, bidding, nearest-driver waves or automatic assignment. The emergency contact remains available without waiting for responses. Preserve blood requests, blood donors, contact enquiries, donations, receipts and role boundaries.

Confirmed choices include city-wide opt-in with future availability, driver-first scheduling, immediate confirmation and estimated totals with explicit fare approval. [Scheduling](driver-availability-and-scheduling.md), [pricing](pricing-and-fare-policy.md) and [notifications](notification-matrix.md) identify configurable proposals. Validate their operational values with NGO staff before release. Additional proposed release defaults include one active comparison request per owner, one primary ambulance per driver, post-trip online collection, and no automatic cancellation fee. Examples use fictional data.

Start with the [user](user-booking-flow.md), [driver](driver-registration-and-booking-flow.md) and [admin](admin-operations.md) journeys.
