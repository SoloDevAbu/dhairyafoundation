import type { Metadata } from "next"
import { IconMessageReport } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { CategoryFilter } from "@/components/admin/complaints/category-filter"
import { ComplaintsTable } from "@/components/admin/complaints/complaints-table"
import { SectionHeader } from "@/components/admin/section-header"
import {
  countComplaints,
  listComplaintOwners,
  listComplaints,
} from "@/lib/admin/complaints"
import { COMPLAINT_TABS, isComplaintCategory } from "@/lib/admin/complaints-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Complaints",
  description: "Problems reported by app users and drivers.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

export default async function ComplaintsPage({
  searchParams,
}: PageProps<"/admin/complaints">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const tab =
    COMPLAINT_TABS.find((t) => t.value === one(params.status)) ??
    COMPLAINT_TABS[0]!
  const rawCategory = one(params.category)
  const category = isComplaintCategory(rawCategory) ? rawCategory : undefined
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)

  const [data, counts, owners] = await Promise.all([
    listComplaints({ filter: tab.value, category, page }),
    countComplaints(category),
    listComplaintOwners(),
  ])
  const href = (status: string, toPage = 1) => {
    const search = new URLSearchParams({ status })
    if (category) search.set("category", category)
    if (toPage > 1) search.set("page", String(toPage))
    return `/admin/complaints?${search}`
  }

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Complaints"
        description="Problems sent from the app by users and drivers. Your answer is shown to them in the app."
        action={<CategoryFilter />}
      />
      <AdminFilterTabs
        label="Filter complaints by status"
        tabs={COMPLAINT_TABS.map((t) => ({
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
          icon={IconMessageReport}
          title={
            tab.value === "all"
              ? "No complaints"
              : `No complaints in "${tab.label}"`
          }
          clearHref={
            category ? `/admin/complaints?status=${tab.value}` : undefined
          }
        />
      ) : (
        <>
          <ComplaintsTable items={data.rows} owners={owners} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={(p) => href(tab.value, p)}
            itemLabel="complaints"
          />
        </>
      )}
    </main>
  )
}
