/**
 * Fare maths from docs/pricing-and-fare-policy.md: money is integer paise,
 * estimate = round_half_up(distance_m × rate_paise_per_km / 1000). No base fare in V2.
 */
export function estimateFarePaise(distanceKm: number, ratePaisePerKm: number) {
  const metres = Math.round(distanceKm * 1000)
  return Math.floor((metres * ratePaisePerKm) / 1000 + 0.5)
}

/** ₹1,250 from paise (Indian digit grouping, whole rupees). */
export function inrFromPaise(paise: number) {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`
}

/** Exact amount to pay: "₹1,250", or "₹1,250.50" when there are paise. */
export function inrExactFromPaise(paise: number) {
  const digits = paise % 100 === 0 ? 0 : 2
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}

/** "₹20/km" (keeps paise when the rate has them: "₹18.50/km"). */
export function ratePerKm(paise: number) {
  const rupees = paise / 100
  const text = Number.isInteger(rupees)
    ? rupees.toString()
    : rupees.toFixed(2)
  return `₹${text}/km`
}
