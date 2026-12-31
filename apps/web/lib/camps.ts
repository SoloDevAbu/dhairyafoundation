// Camps & events (`camps` table), shared by the website and the admin page.
// Dates and times are India wall-clock values. Safe for client components.

import type { CampData, CampInput, CampKind } from "@workspace/shared/schemas"

import { SITE } from "@/lib/site-content"

/** Readable columns. `created_by` is not granted, so `*` would be refused. */
export const CAMP_COLUMNS =
  "id, kind, name, date, start_time, end_time, venue, city, partner, slots_total, description, featured, published"

export type CampRecord = {
  id: string
  kind: string
  name: string
  date: string
  /** HH:MM:SS */
  start_time: string
  end_time: string
  venue: string
  city: string
  partner: string
  slots_total: number
  description: string | null
  featured: boolean
  published: boolean
}

export type Camp = CampData & { id: string }

export const toCamp = (r: CampRecord): Camp => ({
  id: r.id,
  kind: r.kind as CampKind,
  name: r.name,
  date: r.date,
  startTime: r.start_time.slice(0, 5),
  endTime: r.end_time.slice(0, 5),
  venue: r.venue,
  city: r.city,
  partner: r.partner,
  slotsTotal: r.slots_total,
  description: r.description ?? "",
  featured: r.featured,
  published: r.published,
})

/** Form values → the payload of `admin_create_camp` / `admin_update_camp`. */
export const toCampInput = (c: CampData): CampInput => ({
  kind: c.kind,
  name: c.name,
  date: c.date,
  start_time: c.startTime,
  end_time: c.endTime,
  venue: c.venue,
  city: c.city,
  partner: c.partner,
  slots_total: c.slotsTotal,
  description: c.description || null,
  featured: c.featured,
  published: c.published,
})

type CampTimes = Pick<CampData, "date" | "startTime" | "endTime">

/** ISO timestamps with the India offset, e.g. for `<time>` and search engines. */
export const campStart = (c: CampTimes) => `${c.date}T${c.startTime}:00+05:30`
export const campEnd = (c: CampTimes) => `${c.date}T${c.endTime}:00+05:30`

const toTime = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number)
  const suffix = h >= 12 ? "PM" : "AM"
  const hour12 = h % 12 || 12
  return `${String(hour12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`
}

const dayFmt = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
})

/** "Thu, 10 Dec · 10:00 AM – 04:00 PM" */
export function campDateLabel(c: CampTimes) {
  const day = dayFmt.format(new Date(`${c.date}T00:00:00Z`))
  return `${day} · ${toTime(c.startTime)} – ${toTime(c.endTime)}`
}

const kindLabel = (c: Camp) =>
  c.kind === "camp" ? "Blood donation camp" : "Event"

/** The admin's description, or a plain sentence when none was written. */
export const campDescription = (c: Camp) =>
  c.description || `${kindLabel(c)} with ${c.partner} in ${c.city}.`

/** Camps that have not ended yet, soonest first. */
export const upcomingCamps = (camps: Camp[], now: Date) =>
  camps
    .filter((c) => new Date(campEnd(c)) > now)
    .sort((a, b) => campStart(a).localeCompare(campStart(b)))

/** schema.org Event for one camp. */
export const campEventJsonLd = (c: Camp) => ({
  "@type": "Event",
  name: c.name,
  description: campDescription(c),
  startDate: campStart(c),
  endDate: campEnd(c),
  eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  eventStatus: "https://schema.org/EventScheduled",
  isAccessibleForFree: true,
  location: {
    "@type": "Place",
    name: c.venue,
    address: {
      "@type": "PostalAddress",
      streetAddress: c.venue,
      addressLocality: c.city,
      addressCountry: "IN",
    },
  },
  organizer: { "@id": `${SITE.url}/#organization` },
})
