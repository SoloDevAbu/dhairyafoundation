/** IST calendar helpers. Free times and trip lengths are decided by the server. */

/** Days ahead a driver can be booked. */
const HORIZON_DAYS = 30

const IST_OFFSET_MS = 330 * 60_000

/** IST calendar parts for an instant (works whatever the phone's time zone is). */
export function istParts(ms: number) {
  const d = new Date(ms + IST_OFFSET_MS)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  }
}

/** "2026-12-18" (IST date) for an instant. */
export function istDateKey(ms: number) {
  const p = istParts(ms)
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`
}

/** Instant for an IST local date key + "HH:MM". */
export function istInstant(dateKey: string, hhmm: string) {
  const [y, m, d] = dateKey.split("-").map(Number) as [number, number, number]
  const [h, mm] = hhmm.split(":").map(Number) as [number, number]
  return Date.UTC(y, m - 1, d, h, mm) - IST_OFFSET_MS
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "09:30 AM" in IST. */
export function formatIstTime(ms: number) {
  const { hour, minute } = istParts(ms)
  return `${String(hour % 12 || 12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`
}

/** "Fri, 18 Dec" in IST. */
export function formatIstDate(ms: number) {
  const p = istParts(ms)
  return `${WEEKDAYS[p.weekday]}, ${p.day} ${MONTHS[p.month]}`
}

/** "Today" / "Tomorrow" / "Fri, 18 Dec". */
export function relativeIstDate(ms: number, now = Date.now()) {
  const key = istDateKey(ms)
  if (key === istDateKey(now)) return "Today"
  if (key === istDateKey(now + 86_400_000)) return "Tomorrow"
  return formatIstDate(ms)
}

/** The next 30 IST date keys starting today. */
export function horizonDates(now = Date.now()) {
  return Array.from({ length: HORIZON_DAYS }, (_, i) =>
    istDateKey(now + i * 86_400_000)
  )
}
