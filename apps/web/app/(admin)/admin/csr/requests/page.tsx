import type { Metadata } from "next"
import { IconInbox } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { CsrRequestsTable } from "@/components/admin/csr/csr-requests-table"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import { formatInrShort } from "@/lib/csr-content"
import {
  CSR_REQUEST_STATUS_META,
  CSR_REQUEST_STATUSES,
  CSR_REQUESTS,
  type CsrRequestStatus,
} from "@/lib/csr-requests"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "CSR Requests",
  description: "Companies that want to donate their CSR funds.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined

export default async function CsrRequestsPage({
  searchParams,
}: PageProps<"/admin/csr/requests">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const raw = one(params.tab)
  const tab: CsrRequestStatus = CSR_REQUEST_STATUSES.includes(
    raw as CsrRequestStatus
  )
    ? (raw as CsrRequestStatus)
    : "new"

  // TODO(data): list CSR requests from the CSR backend once it exists.
  const all = CSR_REQUESTS
  const items = all.filter((r) => r.status === tab)
  const count = (s: CsrRequestStatus) =>
    all.filter((r) => r.status === s).length
  const received = all.reduce((sum, r) => sum + (r.payment?.amountInr ?? 0), 0)
  const proposed = all
    .filter((r) => r.status === "new" || r.status === "in_discussion")
    .reduce((sum, r) => sum + r.amountInr, 0)

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="CSR Requests"
        description="Companies that want to donate. Call them, share our documents, then record the bank transfer."
      />
      <CsrSampleNote />
      <KpiGrid
        label="CSR request summary"
        className="lg:grid-cols-3"
        items={[
          {
            label: "New requests",
            value: String(count("new")),
            note: "Companies to call",
            noteTone: "primary",
            icon: "file-plus",
          },
          {
            label: "Proposed amount",
            value: formatInrShort(proposed),
            note: "New or in discussion",
            noteTone: "warning",
            icon: "user-dollar",
          },
          {
            label: "Donations received",
            value: formatInrShort(received),
            note: `From ${count("received")} ${count("received") === 1 ? "company" : "companies"}`,
            noteTone: "success",
            icon: "building-bank",
          },
        ]}
      />
      <AdminFilterTabs
        label="Filter CSR requests"
        tabs={CSR_REQUEST_STATUSES.map((t) => ({
          label: CSR_REQUEST_STATUS_META[t].label,
          href: `/admin/csr/requests?tab=${t}`,
          selected: t === tab,
          count: count(t),
        }))}
      />
      {items.length === 0 ? (
        <AdminEmptyState
          icon={IconInbox}
          title={`No ${CSR_REQUEST_STATUS_META[tab].label.toLowerCase()} requests`}
        />
      ) : (
        <CsrRequestsTable items={items} />
      )}
    </main>
  )
}
