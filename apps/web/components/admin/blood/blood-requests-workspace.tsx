"use client"

import { usePathname } from "next/navigation"
import { IconDroplet } from "@tabler/icons-react"

import type {
  BloodRequestRow,
  Paged,
  RequestCounts,
  RequestFilter,
} from "@/lib/admin/blood"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { BloodGroupFilter } from "../blood-group-filter"
import { SectionHeader } from "../section-header"
import { BloodRequestsTable } from "./blood-requests-table"

const TABS: { value: RequestFilter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "fulfilled", label: "Fulfilled" },
  { value: "closed", label: "Cancelled / expired" },
  { value: "all", label: "All" },
]

export function BloodRequestsWorkspace({
  data,
  query,
  filter,
  bloodGroup,
  counts,
}: {
  data: Paged<BloodRequestRow>
  query: string
  filter: RequestFilter
  bloodGroup: string | null
  counts: RequestCounts | null
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || Boolean(bloodGroup) || filter !== "active"

  const listHref = (next: { filter?: RequestFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (bloodGroup) params.set("group", bloodGroup)
    if (f !== "active") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Blood Requests"
        description="Requests from the website and app. Open one to update its status, alert donors or call matching donors."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter requests by status"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ filter: tab.value, page: 1 }),
            selected: tab.value === filter,
            count: counts?.[tab.value],
          }))}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <BloodGroupFilter />
          <AdminSearch
            className="sm:w-72"
            placeholder="Search patient, hospital or phone"
            label="Search blood requests by patient, requester, hospital or phone"
          />
        </div>
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconDroplet}
            title={
              filtered
                ? "No requests match these filters"
                : "No active requests"
            }
            description={
              filtered
                ? undefined
                : "New requests from the website and app appear here."
            }
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <BloodRequestsTable items={data.rows} />
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="requests"
        />
      </div>
    </>
  )
}
