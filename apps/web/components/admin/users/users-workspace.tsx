"use client"

import { usePathname } from "next/navigation"
import { IconUsers } from "@tabler/icons-react"

import type { AccountStatus } from "@workspace/shared"

import type { UsersPage, UserStatusCounts } from "@/lib/admin/users"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminPagination } from "../admin-pagination"
import { AdminSearch } from "../admin-search"
import { SectionHeader } from "../section-header"
import { USER_STATUS_META } from "./user-meta"
import { UsersTable } from "./users-table"

const STATUS_TABS: { value: AccountStatus | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "active", label: USER_STATUS_META.active.label },
  { value: "suspended", label: USER_STATUS_META.suspended.label },
  { value: "deactivated", label: USER_STATUS_META.deactivated.label },
]

export function UsersWorkspace({
  data,
  query,
  status,
  counts,
}: {
  data: UsersPage
  query: string
  status: AccountStatus | null
  counts: UserStatusCounts | null
}) {
  const pathname = usePathname()
  const filtered = Boolean(query || status)

  /** URL for this list with some filters changed. */
  const listHref = (next: { status?: AccountStatus | null; page?: number }) => {
    const params = new URLSearchParams()
    const q = query
    const s = next.status === undefined ? status : next.status
    if (q) params.set("q", q)
    if (s) params.set("status", s)
    if (next.page && next.page > 1) params.set("page", String(next.page))
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Registered Users"
        description="Everyone with an account on the website or the ambulance app. Open a user to see their details or change their access."
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter by account status"
          tabs={STATUS_TABS.map((tab) => ({
            label: tab.label,
            href: listHref({ status: tab.value, page: 1 }),
            selected: tab.value === status,
            count: counts?.[tab.value ?? "all"],
          }))}
        />
        <AdminSearch
          className="sm:w-80"
          placeholder="Search name, email or phone"
          label="Search users by name, email or phone"
        />
      </AdminListToolbar>

      <div className="grid gap-4">
        {data.rows.length === 0 ? (
          <AdminEmptyState
            icon={IconUsers}
            title={filtered ? "No users match these filters" : "No users yet"}
            clearHref={filtered ? pathname : undefined}
          />
        ) : (
          <UsersTable items={data.rows} />
        )}
        <AdminPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          hrefFor={(page) => listHref({ page })}
          itemLabel="users"
        />
      </div>
    </>
  )
}
