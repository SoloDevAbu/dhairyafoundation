import type { Metadata } from "next"
import { IconHistory } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminListToolbar } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { AdminSearch } from "@/components/admin/admin-search"
import { AuditTable } from "@/components/admin/audit/audit-table"
import { AuditTypeFilter } from "@/components/admin/audit/audit-type-filter"
import { DateFilter } from "@/components/admin/date-filter"
import { SectionHeader } from "@/components/admin/section-header"
import { listAuditLogs } from "@/lib/admin/audit"
import { parseAuditType } from "@/lib/admin/audit-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Activity Logs",
  description: "Every change made by admins and the system.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : ""

export default async function AuditLogsPage({
  searchParams,
}: PageProps<"/admin/audit-logs">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const filters = {
    type: one(params.type),
    q: one(params.q),
    from: one(params.from),
    to: one(params.to),
  }
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)
  const data = await listAuditLogs({
    type: parseAuditType(filters.type),
    query: filters.q,
    from: filters.from,
    to: filters.to,
    page,
  })

  const hrefFor = (toPage: number) => {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(filters))
      if (value) search.set(key, value)
    if (toPage > 1) search.set("page", String(toPage))
    const query = search.toString()
    return query ? `/admin/audit-logs?${query}` : "/admin/audit-logs"
  }
  const filtered = Object.values(filters).some(Boolean)

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Activity Logs"
        description="Every change made by admins and the system. Entries can't be edited or deleted."
      />
      <AdminListToolbar>
        <div className="flex flex-wrap items-center gap-2">
          <AuditTypeFilter />
          <DateFilter label="From date" param="from" />
          <DateFilter label="To date" param="to" />
        </div>
        <AdminSearch
          className="sm:w-72"
          placeholder="Search by admin name"
          label="Search activity by admin name"
        />
      </AdminListToolbar>
      {"error" in data ? (
        <AdminLoadError />
      ) : data.rows.length === 0 ? (
        <AdminEmptyState
          icon={IconHistory}
          title={
            filtered ? "No activity matches these filters" : "No activity yet"
          }
          clearHref={filtered ? "/admin/audit-logs" : undefined}
        />
      ) : (
        <>
          <AuditTable items={data.rows} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={hrefFor}
            itemLabel="entries"
          />
        </>
      )}
    </main>
  )
}
