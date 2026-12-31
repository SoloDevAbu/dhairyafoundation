"use client"

import { usePathname } from "next/navigation"
import { IconUsers } from "@tabler/icons-react"

import type {
  DonorCounts,
  DonorFilter,
  DonorListFilter,
  DonorRow,
  Paged,
} from "@/lib/admin/blood"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { BloodGroupFilter } from "../blood-group-filter"
import { SectionHeader } from "../section-header"
import { DonorsTable } from "./donors-table"

const TABS: { value: DonorFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "eligible", label: "Gets alerts" },
  { value: "available", label: "Available" },
  { value: "unverified", label: "Unverified" },
  { value: "paused", label: "Paused" },
]

/**
 * Donor directory (`list`) or the verification queue (`queue`: unverified,
 * available donors, oldest first).
 */
export function DonorsWorkspace({
  mode,
  data,
  query,
  filter,
  bloodGroup,
  counts,
}: {
  mode: "queue" | "list"
  data: Paged<DonorRow>
  query: string
  filter: DonorListFilter
  bloodGroup: string | null
  counts: DonorCounts | null
}) {
  const pathname = usePathname()
  const filtered =
    Boolean(query) ||
    Boolean(bloodGroup) ||
    (mode === "list" && filter !== "all")

  const listHref = (next: { filter?: DonorListFilter; page?: number }) => {
    const params = new URLSearchParams()
    const f = next.filter ?? filter
    if (query) params.set("q", query)
    if (bloodGroup) params.set("group", bloodGroup)
    if (mode === "list" && f !== "all") params.set("status", f)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      {mode === "queue" ? (
        <SectionHeader
          as="page"
          title="Donor Applications"
          description="New donors from the website and app. Call to confirm their details, then verify them so they get emergency alerts."
        />
      ) : (
        <SectionHeader
          as="page"
          title="Donors List"
          description="Every registered blood donor. “Gets alerts” = verified, available and past the 90-day gap."
        />
      )}

      <AdminListToolbar>
        {mode === "list" ? (
          <AdminFilterTabs
            label="Filter donors"
            tabs={TABS.map((tab) => ({
              label: tab.label,
              href: listHref({ filter: tab.value, page: 1 }),
              selected: tab.value === filter,
              count: counts?.[tab.value],
            }))}
          />
        ) : (
          <p className="text-sm font-medium">
            {data.total} donor{data.total === 1 ? "" : "s"} waiting
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <BloodGroupFilter />
          <AdminSearch
            className="sm:w-72"
            placeholder="Search name, phone or area"
            label="Search donors by name, phone or area"
          />
        </div>
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconUsers}
            title={
              filtered
                ? "No donors match these filters"
                : mode === "queue"
                  ? "No donors waiting for verification"
                  : "No donors yet"
            }
            description={
              filtered
                ? undefined
                : "Donors who register on the website or app appear here."
            }
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <DonorsTable items={data.rows} mode={mode} />
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="donors"
        />
      </div>
    </>
  )
}
