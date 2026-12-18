"use client"

import { usePathname } from "next/navigation"
import { IconHeartHandshake } from "@tabler/icons-react"

import type { AidCounts } from "@/lib/admin/aid"
import type { Paged } from "@/lib/admin/blood"
import {
  AID_FILTER_TABS,
  type AidApplication,
  type AidFilter,
} from "@/lib/admin/aid-meta"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { SectionHeader } from "../section-header"
import { AidApplicationsTable } from "./aid-applications-table"
import { AidUrgencyFilter } from "./aid-urgency-filter"

export function AidApplicationsWorkspace({
  data,
  query,
  filter,
  urgency,
  counts,
}: {
  data: Paged<AidApplication>
  query: string
  filter: AidFilter
  urgency: string | null
  counts: AidCounts | null
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || Boolean(urgency) || filter !== "active"

  const listHref = (next: { filter?: AidFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (urgency) params.set("urgency", urgency)
    if (f !== "active") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Medical Aid Applications"
        description="Applications from the website. Open one to check documents, complete the checklist, record the committee decision and pay the hospital."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter applications by status"
          tabs={AID_FILTER_TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ filter: tab.value, page: 1 }),
            selected: tab.value === filter,
            count: counts?.[tab.value],
          }))}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <AidUrgencyFilter />
          <AdminSearch
            className="sm:w-72"
            placeholder="Search ID, patient, hospital or phone"
            label="Search aid applications by reference, patient, applicant, hospital, treatment or phone"
          />
        </div>
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconHeartHandshake}
            title={
              filtered
                ? "No applications match these filters"
                : "No active applications"
            }
            description={
              filtered
                ? undefined
                : "New applications from the website appear here."
            }
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <AidApplicationsTable items={data.rows} />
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
