export type ValueFormat = "inr" | "inr-lakh" | "count"

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
})

export function formatValue(value: number, format: ValueFormat) {
  if (format === "inr") return inr.format(value)
  if (format === "inr-lakh") return `₹${value.toLocaleString("en-IN")}L`
  return value.toLocaleString("en-IN")
}

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** "01 Dec 2026" from a plain ISO date ("2026-12-01"). */
export const formatDate = (isoDate: string) =>
  dateFmt.format(new Date(`${isoDate}T00:00:00Z`))

const timeFmt = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
})

/** "02:41 AM" (IST) from an ISO timestamp. */
export const formatTime = (isoTimestamp: string) =>
  timeFmt.format(new Date(isoTimestamp)).toUpperCase()

/** Compact age: "12m ago", "2h ago", "1d ago". */
export function formatAgo(minutes: number) {
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h ago`
  return `${Math.floor(minutes / 1_440)}d ago`
}
