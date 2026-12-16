# Request, response and booking transitions

These are V2 wire and persistence values. Legacy statuses stay readable. Use server time, an authenticated actor and one transaction per command. Append event ID, previous and next state, actor, time and reason. Reject every transition outside this table.

```mermaid
stateDiagram-v2
    [*] --> created
    created --> broadcasting
    broadcasting --> collecting
    broadcasting --> no_drivers_available
    collecting --> no_drivers_available
    collecting --> confirmed
    collecting --> expired
    collecting --> cancelled
```

## Request

Creation and recipient enumeration commit together. The transient creation stages end in `collecting` if any invitations exist, otherwise `no_drivers_available`. External delivery is asynchronous. While collecting, the owner can cancel or confirm. Close early as `no_drivers_available` if all recipients decline, withdraw or lose eligibility. At or after the deadline, even with positive responses, close as `expired`. Check the clock on every transition even when cleanup is late. A confirmed request stays closed after downstream cancellation.

## Response

| From | To | Who and when |
|---|---|---|
| pending | accepted / rejected | Invited eligible driver before expiry. Accept freezes a quote and keeps other responses open. |
| pending | expired | System on invitation invalidation or request closure. |
| accepted | withdrawn | Driver before confirmation, or system when eligibility is revoked. |
| accepted | selected | User confirms this response with a free slot. |
| accepted | not_selected | Same transaction confirms another response. |
| accepted | expired | Parent expires or is cancelled. |

Selecting a comparison card is local UI state. A response becomes `selected` only at confirmation. Terminal responses cannot be reopened.

## Booking

```mermaid
stateDiagram-v2
    [*] --> confirmed
    confirmed --> driver_en_route
    driver_en_route --> arrived_at_pickup
    arrived_at_pickup --> in_progress
    in_progress --> completed
    confirmed --> cancelled
    driver_en_route --> cancelled
    arrived_at_pickup --> cancelled
    arrived_at_pickup --> no_show
```

- Only the requester creates a booking. Only the assigned approved driver progresses pickup, arrival, transport and completion in order. Reject early departure, overlap with a live ride and duplicate progress. Tracking starts at `driver_en_route` and ends at every terminal state.
- The owner can reschedule while `confirmed` before pickup time, with the same driver, ambulance, route and quote. Increment schedule version and replace reminders. Cancellation by user, assigned driver or admin requires a reason before transport begins. Record the actor separately.
- After arrival and scheduled time, an admin may record `no_show` with documented contact attempts. Escalate later disruptions to operations. No automatic completion or no-show on a missed ping.
- Cancellation or no-show releases reserved time immediately. Completion retains any remaining turnaround. Payment and dispute states follow [fare policy](pricing-and-fare-policy.md) independently.
