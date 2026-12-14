"use client"

import { usePathname } from "next/navigation"
import { IconUserSearch } from "@tabler/icons-react"

import type { MatchingDonor, Paged } from "@/lib/admin/blood"
import { formatBloodGroup } from "@/lib/blood-meta"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { BloodGroupFilter } from "../blood-group-filter"
import { SectionHeader } from "../section-header"
import { DonorsTable } from "./donors-table"

/** Donors who can give now: available and past the 90-day gap. */
export function DonorMatchingWorkspace({
  data,
  area,
  bloodGroup,
  verifiedOnly,
}: {
  data: Paged<MatchingDonor>
  area: string
  bloodGroup: string | null
  verifiedOnly: boolean
}) {
  const pathname = usePathname()
  const filtered = Boolean(area) || Boolean(bloodGroup) || verifiedOnly

  const listHref = (next: { verified?: boolean; page?: number }) => {
    const params = new URLSearchParams()
    if (area) params.set("q", area)
    if (bloodGroup) params.set("group", bloodGroup)
    if (next.verified ?? verifiedOnly) params.set("verified", "1")
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Donor Matching"
        description="Find donors who can give blood now: available and at least 90 days since their last donation. Call them, then record the donation."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Verification"
          tabs={[
            {
              label: "All eligible",
              href: listHref({ verified: false, page: 1 }),
              selected: !verifiedOnly,
            },
            {
              label: "Verified only",
              href: listHref({ verified: true, page: 1 }),
              selected: verifiedOnly,
            },
          ]}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <BloodGroupFilter />
          <AdminSearch
            className="sm:w-72"
            placeholder="Area or locality"
            label="Filter donors by area or locality"
          />
        </div>
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconUserSearch}
            title={
              bloodGroup
                ? `No ${formatBloodGroup(bloodGroup)} donors can give right now`
                : "No donors can give right now"
            }
            description="Try another area, or include unverified donors."
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <DonorsTable items={data.rows} mode="list" />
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
