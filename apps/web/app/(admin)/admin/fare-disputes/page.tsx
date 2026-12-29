import type { Metadata } from "next"
import { IconReceiptRupee } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { DisputesTable } from "@/components/admin/fare-disputes/disputes-table"
import { SectionHeader } from "@/components/admin/section-header"
import { countFareDisputes, listFareDisputes } from "@/lib/admin/fare-disputes"
import { DISPUTE_TABS } from "@/lib/admin/fare-disputes-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Fare Disputes",
  description: "Completed trips where the fare amounts do not match.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

export default async function FareDisputesPage({
  searchParams,
}: PageProps<"/admin/fare-disputes">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const tab =
    DISPUTE_TABS.find((t) => t.value === one(params.status)) ?? DISPUTE_TABS[0]!
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)

  const [data, counts] = await Promise.all([
    listFareDisputes({ tab: tab.value, page }),
    countFareDisputes(),
  ])
  const href = (status: string, toPage = 1) =>
    `/admin/fare-disputes?status=${status}${toPage > 1 ? `&page=${toPage}` : ""}`

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Fare Disputes"
        description="Trips where the agreed fare, the driver's amount and the user's amount do not match."
      />
      <AdminFilterTabs
        label="Filter fare disputes by status"
        tabs={DISPUTE_TABS.map((t) => ({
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
          icon={IconReceiptRupee}
          title={`No fare disputes in "${tab.label}"`}
        />
      ) : (
        <>
          <DisputesTable items={data.rows} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={(p) => href(tab.value, p)}
            itemLabel="fare disputes"
          />
        </>
      )}
    </main>
  )
}
