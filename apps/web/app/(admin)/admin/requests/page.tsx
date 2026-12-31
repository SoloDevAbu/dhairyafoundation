import type { Metadata } from "next"
import { IconInbox } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { CityFilter } from "@/components/admin/ambulance/city-filter"
import { IntakeModeNotice } from "@/components/admin/ambulance/intake-mode-notice"
import { RequestsTable } from "@/components/admin/ambulance/requests-table"
import { AutoRefresh } from "@/components/admin/auto-refresh"
import { DateFilter } from "@/components/admin/date-filter"
import { SectionHeader } from "@/components/admin/section-header"
import {
  countRequests,
  getIntakeMode,
  isUuid,
  listRequests,
} from "@/lib/admin/ambulance-ops"
import { REQUEST_TABS } from "@/lib/admin/ambulance-ops-meta"
import { listCityOptions } from "@/lib/admin/coverage"
import { istDay } from "@/lib/admin/ist-day"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Requests",
  description: "Monitor ambulance requests, driver responses and follow-ups.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

export default async function RequestsPage({
  searchParams,
}: PageProps<"/admin/requests">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const tab =
    REQUEST_TABS.find((t) => t.value === one(params.tab)) ?? REQUEST_TABS[0]!
  const city = one(params.city)
  const cityId = city && isUuid(city) ? city : undefined
  const day = one(params.date)
  const date = istDay(day) ? day : undefined
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)

  const [data, counts, cities, intakeMode] = await Promise.all([
    listRequests({ tab: tab.value, cityId, date, page }),
    countRequests(cityId, date),
    listCityOptions(),
    getIntakeMode(),
  ])
  const href = (value: string, toPage = 1) => {
    const query = new URLSearchParams({ tab: value })
    if (cityId) query.set("city", cityId)
    if (date) query.set("date", date)
    if (toPage > 1) query.set("page", String(toPage))
    return `/admin/requests?${query}`
  }

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <AutoRefresh tables={["ambulance_requests", "driver_responses"]} />
      <SectionHeader
        as="page"
        title="Ambulance Requests"
        description="Every request reaches all eligible drivers in the pickup city. Users choose the driver; admins follow up, never assign."
        action={
          <div className="flex flex-wrap gap-2">
            <DateFilter label="Filter by request date" />
            <CityFilter cities={cities} />
          </div>
        }
      />
      <IntakeModeNotice mode={intakeMode} />
      <AdminFilterTabs
        label="Filter requests"
        tabs={REQUEST_TABS.map((t) => ({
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
          icon={IconInbox}
          title={`No requests in "${tab.label}"`}
          clearHref={
            cityId || date ? `/admin/requests?tab=${tab.value}` : undefined
          }
        />
      ) : (
        <>
          <RequestsTable items={data.rows} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={(p) => href(tab.value, p)}
            itemLabel="requests"
          />
        </>
      )}
    </main>
  )
}
