// Admin Camps & Events: seeded from the public Camps page content so both
// screens show the same camps.
// TODO(data): store camps in Supabase (camps table) and have the public
// /camps page read published rows, so admin changes go live on the website.

import type { CampData } from "@workspace/shared/schemas"

import { CAMPS, FEATURED_DRIVE } from "@/lib/camps-content"

export type AdminCamp = CampData & {
  id: string
  /** Donors who pre-registered a slot. */
  slotsReserved: number
}

/** "2026-12-10T10:00:00+05:30" → { date: "2026-12-10", time: "10:00" } */
const splitIso = (iso: string) => ({
  date: iso.slice(0, 10),
  time: iso.slice(11, 16),
})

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

/** Same format the public camp cards use: "Thu, 10 Dec · 10:00 AM – 04:00 PM". */
export function campDateLabel(
  c: Pick<CampData, "date" | "startTime" | "endTime">
) {
  const day = dayFmt.format(new Date(`${c.date}T00:00:00Z`))
  return `${day} · ${toTime(c.startTime)} – ${toTime(c.endTime)}`
}

const featuredStart = splitIso(FEATURED_DRIVE.startDate)

export const ADMIN_CAMPS: AdminCamp[] = [
  {
    id: "CMP-101",
    kind: "event",
    name: FEATURED_DRIVE.title,
    date: featuredStart.date,
    startTime: featuredStart.time,
    endTime: splitIso(FEATURED_DRIVE.endDate).time,
    venue: FEATURED_DRIVE.venue,
    city: FEATURED_DRIVE.city,
    partner: FEATURED_DRIVE.partner,
    slotsTotal: FEATURED_DRIVE.slotsTotal,
    slotsReserved: FEATURED_DRIVE.slotsReserved,
    description: FEATURED_DRIVE.description,
    featured: true,
    published: true,
  },
  ...CAMPS.map((c, i): AdminCamp => {
    const start = splitIso(c.startDate)
    return {
      id: `CMP-${102 + i}`,
      kind: "camp",
      name: c.name,
      date: start.date,
      startTime: start.time,
      endTime: splitIso(c.endDate).time,
      venue: c.address,
      city: c.city,
      partner: c.partner,
      slotsTotal: 120,
      slotsReserved: [64, 38, 91][i] ?? 0,
      description: "",
      featured: false,
      published: true,
    }
  }),
  {
    id: "CMP-105",
    kind: "camp",
    name: "Wardha Road College Drive",
    date: "2026-12-20",
    startTime: "10:00",
    endTime: "15:00",
    venue: "Amolakchand College Auditorium",
    city: "Yavatmal",
    partner: "Civil Hospital Blood Bank",
    slotsTotal: 150,
    slotsReserved: 0,
    description: "",
    featured: false,
    published: false,
  },
]
