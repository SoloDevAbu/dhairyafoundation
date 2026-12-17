# Booking an ambulance

## Request and compare

1. Sign in with mobile OTP. Confirm both address pins and review readable pickup and destination labels. Correct an unsupported pickup before submission. Display the NGO phone action throughout.
2. Submit once. Show route, estimated distance, response deadline and a cancel action. Restore the request by ID after reconnecting. An empty list while waiting is distinct from a closed request.
3. Render one card per accepting driver. Show the approved portrait, vehicle photo, verified name, category, facilities, rating and review count, ₹/km and estimated total. Show **New** for zero reviews. Sort initially by acceptance time with response ID as tie-breaker. Allow lowest estimate, highest rating and category filters. Keep unrated drivers last for rating sort.
4. Let the user compare while more drivers respond. Keep selection by response ID even as the order changes. No exact driver position or private documents appear here.

### Example · Pune → Mumbai

For an illustrative 150 km estimate, these drivers all accepted the same request.

| Driver | Category | Verified facilities | Rating | Rate | Estimate |
|---|---|---|---|---|---|
| Rajesh | Basic | Stretcher | 4.5 (12) | ₹15/km | ₹2,250 |
| Amit | Medium | Oxygen, stretcher | 4.8 (18) | ₹20/km | ₹3,000 |
| Suresh | Advanced | Monitor, oxygen | New | ₹30/km | ₹4,500 |

Facilities are verified individually. A category alone makes no equipment guarantee.

## Choose and confirm

Pick a card to see its driver's available dates, then choose a start in IST. Review ambulance, rate, distance, estimate, payment method, route and time. Confirm once. A booking code and the selected driver appear immediately on success. Dismissal or back navigation reserves nothing.

| Situation | User recovery |
|---|---|
| No recipients, all decline or time expires | Show the specific result, contact option and explicit retry with a new request. |
| No suitable slot or withdrawn response | Return to other responses without resubmitting while the request is open. |
| Another user takes the slot | Refresh times for that driver. Never substitute another driver. |
| Timeout after confirmation | Retry with the same key and reload the request before offering a new booking. |
| Confirmed | Show in Upcoming with reminders, cancel and reschedule actions. Track from driver departure, then display payment, receipt where applicable, feedback and complaint actions. |

See [state transitions](booking-state-machines.md) for the exact cutoffs.
