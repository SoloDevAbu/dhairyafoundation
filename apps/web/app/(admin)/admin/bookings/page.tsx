import type { Metadata } from "next"
import { IconCalendarOff } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { BookingsTable } from "@/components/admin/ambulance/bookings-table"
import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { SectionHeader } from "@/components/admin/section-header"
import {
  AMBULANCE_BOOKINGS,
  BOOKING_TABS,
  type BookingTab,
  bookingTab,
} from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Bookings",
  description: "Confirmed, live and past ambulance journeys.",
}

const TAB_LABELS: Record<BookingTab, string> = {
  upcoming: "Upcoming",
  live: "Live",
  flagged: "Flagged",
  completed: "Completed",
  cancelled: "Cancelled / no-show",
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined)

export default async function BookingsPage({ searchParams }: PageProps<"/admin/bookings">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const raw = one(params.tab)
  const tab: BookingTab = BOOKING_TABS.includes(raw as BookingTab) ? (raw as BookingTab) : "upcoming"

  // TODO(data): bookings admin projection (W05 backend gap: name not in api-contracts yet).
  const all = [...AMBULANCE_BOOKINGS].sort(
    (a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime()
  )
  const items = all.filter((b) => bookingTab(b) === tab)
  const count = (t: BookingTab) => all.filter((b) => bookingTab(b) === t).length

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Ambulance Bookings"
        description="Scheduled journeys the users confirmed. Cancel or record a no-show from the booking page."
      />
      <SampleDataNote />
      <AdminFilterTabs
        label="Filter bookings"
        tabs={BOOKING_TABS.map((t) => ({
          label: TAB_LABELS[t],
          href: `/admin/bookings?tab=${t}`,
          selected: t === tab,
          count: count(t),
        }))}
      />
      {items.length === 0 ? (
        <AdminEmptyState icon={IconCalendarOff} title={`No ${TAB_LABELS[tab].toLowerCase()} bookings`} />
      ) : (
        <BookingsTable items={items} />
      )}
    </main>
  )
}
