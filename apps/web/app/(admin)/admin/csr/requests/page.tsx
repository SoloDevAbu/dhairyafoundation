import type { Metadata } from "next"
import { IconInbox } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { CsrRequestsTable } from "@/components/admin/csr/csr-requests-table"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  CSR_REQUEST_STATUS_META,
  CSR_REQUEST_TABS,
  CSR_REQUESTS,
  type CsrRequestStatus,
  formatInrShort,
} from "@/lib/csr-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Company CSR Requests",
  description: "Review company sponsor requests and manage CSR partnerships.",
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined)

export default async function CsrRequestsPage({ searchParams }: PageProps<"/admin/csr/requests">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const raw = one(params.tab)
  const tab: CsrRequestStatus = CSR_REQUEST_TABS.includes(raw as CsrRequestStatus)
    ? (raw as CsrRequestStatus)
    : "new"

  // TODO(data): list CSR requests from the CSR backend once it exists.
  const all = CSR_REQUESTS
  const items = all.filter((r) => r.status === tab)
  const count = (s: CsrRequestStatus) => all.filter((r) => r.status === s).length
  const received = all.flatMap((r) => r.transfers).reduce((sum, t) => sum + t.amountInr, 0)
  const pipeline = all
    .filter((r) => r.status === "in_discussion" || r.status === "approved")
    .reduce((sum, r) => sum + (r.agreedAmountInr ?? r.proposedAmountInr), 0)

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Company CSR Requests"
        description="Sponsor requests from the public CSR page. Call the company, agree and verify, then record NEFT/RTGS funding."
      />
      <CsrSampleNote />
      <KpiGrid
        label="CSR request summary"
        className="lg:grid-cols-4"
        items={[
          { label: "New requests", value: String(count("new")), note: "Reply within 3 working days", noteTone: "primary", icon: "file-plus" },
          { label: "In pipeline", value: formatInrShort(pipeline), note: "In discussion or approved", noteTone: "warning", icon: "user-dollar" },
          { label: "Funds received", value: formatInrShort(received), note: "By NEFT / RTGS", noteTone: "success", icon: "building-bank" },
          { label: "Funded partners", value: String(count("funded")), note: "Reports due to them", noteTone: "neutral", icon: "circle-check" },
        ]}
      />
      <AdminFilterTabs
        label="Filter CSR requests"
        tabs={CSR_REQUEST_TABS.map((t) => ({
          label: CSR_REQUEST_STATUS_META[t].label,
          href: `/admin/csr/requests?tab=${t}`,
          selected: t === tab,
          count: count(t),
        }))}
      />
      {items.length === 0 ? (
        <AdminEmptyState icon={IconInbox} title={`No ${CSR_REQUEST_STATUS_META[tab].label.toLowerCase()} requests`} />
      ) : (
        <CsrRequestsTable items={items} />
      )}
    </main>
  )
}
