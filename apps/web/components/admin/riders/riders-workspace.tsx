"use client"

import { usePathname } from "next/navigation"
import { IconAmbulance } from "@tabler/icons-react"

import type {
  Paged,
  RiderCounts,
  RiderFilter,
  RiderRow,
} from "@/lib/admin/riders"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { SectionHeader } from "../section-header"
import { RidersTable } from "./riders-table"

const TABS: { value: RiderFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "approved", label: "Approved" },
  { value: "online", label: "Online now" },
  { value: "pending", label: "Pending" },
  { value: "suspended", label: "Suspended" },
  { value: "rejected", label: "Rejected" },
]

export function RidersWorkspace({
  data,
  query,
  filter,
  counts,
}: {
  data: Paged<RiderRow>
  query: string
  filter: RiderFilter
  counts: RiderCounts | null
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || filter !== "all"

  /** URL of this list with the filter or page changed. */
  const listHref = (next: { filter?: RiderFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (f !== "all") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Ambulance Riders (Drivers)"
        description="Drivers on the ambulance app. Open a rider to see their documents, dispatch checks and dues."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter riders"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ filter: tab.value, page: 1 }),
            selected: tab.value === filter,
            count: counts?.[tab.value],
          }))}
        />
        <AdminSearch
          className="sm:w-80"
          placeholder="Search name, phone or vehicle"
          label="Search riders by name, phone or vehicle number"
        />
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconAmbulance}
            title={filtered ? "No riders match these filters" : "No riders yet"}
            description={
              filtered
                ? undefined
                : "Riders appear here once their application is approved."
            }
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <RidersTable items={data.rows} />
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="riders"
        />
      </div>
    </>
  )
}
