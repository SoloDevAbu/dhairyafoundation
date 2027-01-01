import type { Metadata } from "next"
import { IconCalendarOff } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { AdminSearch } from "@/components/admin/admin-search"
import { BookingsTable } from "@/components/admin/ambulance/bookings-table"
import { CityFilter } from "@/components/admin/ambulance/city-filter"
import { IntakeModeNotice } from "@/components/admin/ambulance/intake-mode-notice"
import { AutoRefresh } from "@/components/admin/auto-refresh"
import { DateFilter } from "@/components/admin/date-filter"
import { SectionHeader } from "@/components/admin/section-header"
import { UrlSelectFilter } from "@/components/admin/url-select-filter"
import {
  countBookings,
  getIntakeMode,
  isUuid,
  listBookings,
  listDriverOptions,
} from "@/lib/admin/ambulance-ops"
import { BOOKING_TABS } from "@/lib/admin/ambulance-ops-meta"
import { listCityOptions } from "@/lib/admin/coverage"
import { istDay } from "@/lib/admin/ist-day"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Bookings",
  description: "Confirmed, live and past ambulance journeys.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

export default async function BookingsPage({
  searchParams,
}: PageProps<"/admin/bookings">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const tab =
    BOOKING_TABS.find((t) => t.value === one(params.tab)) ?? BOOKING_TABS[0]!
  const city = one(params.city)
  const cityId = city && isUuid(city) ? city : undefined
  const driver = one(params.driver)
  const riderId = driver && isUuid(driver) ? driver : undefined
  const query = one(params.q)?.trim() ?? ""
  const day = one(params.date)
  const date = istDay(day) ? day : undefined
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)

  const [data, counts, cities, drivers, intakeMode] = await Promise.all([
    listBookings({ tab: tab.value, cityId, riderId, date, query, page }),
    countBookings(cityId, date, riderId),
    listCityOptions(),
    listDriverOptions(),
    getIntakeMode(),
  ])
  const href = (value: string, toPage = 1) => {
    const search = new URLSearchParams({ tab: value })
    if (cityId) search.set("city", cityId)
    if (riderId) search.set("driver", riderId)
    if (date) search.set("date", date)
    if (query) search.set("q", query)
    if (toPage > 1) search.set("page", String(toPage))
    return `/admin/bookings?${search}`
  }

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <AutoRefresh tables={["bookings"]} />
      <SectionHeader
        as="page"
        title="Ambulance Bookings"
        description="Scheduled journeys the users confirmed. Cancel or record a no-show from the booking page."
        action={
          <div className="flex flex-wrap gap-2">
            <DateFilter label="Filter by pickup date" />
            <CityFilter cities={cities} />
            <UrlSelectFilter
              param="driver"
              label="Filter by driver"
              allLabel="All drivers"
              options={drivers}
              className="max-w-60"
            />
          </div>
        }
      />
      <IntakeModeNotice mode={intakeMode} />
      <AdminSearch
        placeholder="Search by booking code"
        label="Search bookings by booking code"
        className="max-w-md"
      />
      <AdminFilterTabs
        label="Filter bookings"
        tabs={BOOKING_TABS.map((t) => ({
          label: t.label,
          href: href(t.value),
          selected: t === tab,
          count: counts?.[t.value],
        }))}
      />
      {"error" in data ? (
        <AdminLoadError />
      ) : data.rows.length === 0 ? (
        <AdminEmptyState
          icon={IconCalendarOff}
          title={`No bookings in "${tab.label}"`}
          clearHref={
            cityId || riderId || date || query
              ? `/admin/bookings?tab=${tab.value}`
              : undefined
          }
        />
      ) : (
        <>
          <BookingsTable items={data.rows} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={(p) => href(tab.value, p)}
            itemLabel="bookings"
          />
        </>
      )}
    </main>
  )
}
