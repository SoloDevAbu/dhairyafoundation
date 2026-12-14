"use client"

import { usePathname } from "next/navigation"
import { IconClipboardCheck } from "@tabler/icons-react"

import type {
  ApplicationCounts,
  ApplicationFilter,
  Paged,
  RiderApplicationRow,
} from "@/lib/admin/riders"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { SectionHeader } from "../section-header"
import { ApplicationsTable } from "./applications-table"

const TABS: { value: ApplicationFilter; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
]

export function ApplicationsWorkspace({
  data,
  query,
  filter,
  counts,
}: {
  data: Paged<RiderApplicationRow>
  query: string
  filter: ApplicationFilter
  counts: ApplicationCounts | null
}) {
  const pathname = usePathname()

  /** URL of this list with the filter or page changed. */
  const listHref = (next: { filter?: ApplicationFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (f !== "pending") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  const empty =
    query || filter !== "pending"
      ? { title: "No applications match these filters", clear: true }
      : {
          title: "No applications waiting for review",
          description:
            "New rider applications from the mobile app will appear here.",
          clear: false,
        }

  return (
    <>
      <SectionHeader
        as="page"
        title="Rider Approvals"
        description="Applications from the ambulance app. Open one to check the documents and approve or reject the rider."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter applications by status"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ filter: tab.value, page: 1 }),
            selected: tab.value === filter,
            count: counts?.[tab.value],
          }))}
        />
        <AdminSearch
          className="sm:w-80"
          placeholder="Search name, phone, vehicle or area"
          label="Search applications by name, phone, vehicle number or area"
        />
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconClipboardCheck}
            title={empty.title}
            description={empty.description}
            clearHref={empty.clear ? pathname : undefined}
          />
        ) : (
          <ApplicationsTable items={data.rows} />
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="applications"
        />
      </div>
    </>
  )
}
