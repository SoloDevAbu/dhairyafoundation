# NGO operations

| Queue | Decisions and evidence |
|---|---|
| Applications | Review each private document, ownership, vehicle number, service city, category, declared facilities and both photos. Approve only complete verified records. Return specific rejection reasons. Resubmission preserves earlier decisions. |
| People and fleet | Search and page through users, drivers and vehicles by status and city. Suspend or restore with a reason. Invalidate affected open responses and review upcoming commitments before any cancellation. |
| Coverage | Maintain active cities, unambiguous service boundaries, facility names and configurable booking defaults. Preview affected drivers. Retain references for historical records. Review anomalous rates without editing accepted quotes. |
| Live requests | Inspect time since creation, recipient and delivery counts, accepts, rejects and deadline. Follow up on failed notifications or zero coverage. Never select a responding driver on a user's behalf. |
| Bookings | Filter by date, city, driver and status. Review events, missed pickups, cancellations, no-shows and overlaps. Contact affected parties for disruptions. A different driver requires a new user choice. |
| Financial and complaints | Investigate mismatch evidence, unconfirmed collections and delayed captures. Link complaints to booking history, assign an owner, record resolution and notify the complainant. Retain commission and settlement records. |

## Escalation

Keep the NGO phone visible for unsupported pickups, empty results and disrupted transfers. A suspended or unverified driver cannot start another journey. Flag future affected bookings immediately. For a journey already in progress, alert a duty admin for assisted resolution and preserve the event trail. Do not silently reassign, cancel or mark it complete.

Every sensitive read requires current authorization. Record the actor, object, reason, timestamp and changed fields for each admin mutation. Omit identity document contents and raw addresses from logs. Report city-level recipient reach, acceptance count, time to first response, confirmations per request, cancellation reasons, complaints and settlement exceptions. Use distinct requests as the denominator for conversion, even with multiple responses.

Follow [production procedures](production-readiness.md) for recovery and release checks.
