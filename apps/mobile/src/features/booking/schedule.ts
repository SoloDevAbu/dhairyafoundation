import type { DriverProfile, Slot } from "@/features/booking/types"

/**
 * Scheduling rules from docs/driver-availability-and-scheduling.md (initial values):
 * IST calendar, 30 local dates, 30-minute grid, 30 min turnaround,
 * 40 km/h planning speed, 60 min earliest departure lead.
 */
export const SCHEDULE = {
  horizonDays: 30,
  gridMin: 30,
  turnaroundMin: 30,
  planningKmh: 40,
  leadMin: 60,
} as const

const IST_OFFSET_MS = 330 * 60_000
const MIN = 60_000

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

/** Planned trip time, rounded up to whole grid steps (at least one). */
export function plannedDurationMin(distanceKm: number) {
  const metresPerMin = (SCHEDULE.planningKmh * 1000) / 60
  const raw = (distanceKm * 1000) / metresPerMin
  return Math.max(1, Math.ceil(raw / SCHEDULE.gridMin)) * SCHEDULE.gridMin
}

/** The next 30 IST date keys starting today. */
export function horizonDates(now = Date.now()) {
  return Array.from({ length: SCHEDULE.horizonDays }, (_, i) =>
    istDateKey(now + i * 86_400_000)
  )
}

/**
 * Selectable starts for one driver on one IST date: inside working hours,
 * at least the lead time from now, and the whole [start, end + turnaround)
 * interval free of the driver's existing blocks.
 */
export function slotsForDate(
  driver: DriverProfile,
  dateKey: string,
  distanceKm: number,
  busy: Slot[],
  now = Date.now()
): Slot[] {
  const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay()
  const blockMin = plannedDurationMin(distanceKm) + SCHEDULE.turnaroundMin
  const earliest = now + SCHEDULE.leadMin * MIN
  const slots: Slot[] = []
  for (const [day, from, to] of driver.weeklyHours) {
    if (day !== weekday) continue
    const windowStart = istInstant(dateKey, from)
    const windowEnd = istInstant(dateKey, to)
    for (
      let start = windowStart;
      start + blockMin * MIN <= windowEnd;
      start += SCHEDULE.gridMin * MIN
    ) {
      if (start < earliest) continue
      const end = start + blockMin * MIN
      const clash = busy.some((b) => start < b.end && b.start < end)
      if (!clash) slots.push({ start, end })
    }
  }
  return slots
}
