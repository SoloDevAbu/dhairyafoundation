# Driver pricing and fare accountability

## Comparable estimates

Use one server-side estimate for all responses. Reuse PostGIS geography distance times the configured road multiplier, rounded to whole metres, until a routing service is separately approved. Show it as an estimate. Reject zero distance, invalid points and nonpositive rates.

Drivers enter rupees per kilometre with up to two decimal places. Persist integer paise. Estimate in paise by rounding **distance in metres × rate in paise per km / 1,000** once to the nearest paise, half up. A 150,000 m route at 2,000 paise/km yields 300,000 paise (₹3,000). No global base or minimum fare applies to V2.

At acceptance, bind the driver, vehicle, effective rate, request distance, estimate and expiry. If the preview rate changed before acceptance, show a fresh preview and require a new tap. Later changes apply only to subsequent acceptances. Confirmation copies the accepted terms, sets the agreed fare to the estimate and freezes the current commission in basis points. Rescheduling the same route and driver keeps those terms.

## Collection and changes

- Booking confirmation is independent of payment. Preserve cash and online choices. For V2, create online orders after completion against the agreed amount to avoid charging for unperformed journeys. Only verified Razorpay webhooks settle online payment. Deduplicate events and enforce one capture per booking.
- Before completion a driver may request one pending adjustment with amount and reason. Only explicit user approval changes the agreed fare. Rejection, expiry, cancellation or completion leaves the prior amount intact. Never change a captured fare.
- Retain cash collection reporting, user confirmation and admin dispute flags for mismatches. The existing ledger posts commission once per completed cash trip, or once on verified online capture. Snapshot basis points and round paise once. Preserve dues blocking for new business and existing settlement controls.
- Proposed default is no automatic cancellation or no-show fee. Release the block without commission. Route any unexpected capture, legacy prepaid cancellation or duplicate charge to reconciliation with a provider reference and audited resolution. Never erase ledger history.

See [ADR-010](decisions/010-driver-pricing-and-fare-estimation.md) and [operations](admin-operations.md).
