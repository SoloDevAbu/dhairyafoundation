import type { Metadata } from "next"

import { DisbursementsTable } from "@/components/admin/disbursements/disbursements-table"
import { ExportActions } from "@/components/admin/export-actions"
import { formatDate } from "@/components/admin/format"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  DISBURSEMENT_KPIS,
  DISBURSEMENT_STATUS_META,
  DISBURSEMENTS,
} from "@/lib/admin-medical-aid-finance-content"

export const metadata: Metadata = {
  title: "Hospital Disbursements",
  description: "Payouts made directly to verified hospital accounts.",
}

export default function DisbursementsPage() {
  const exportRows = [
    [
      "Application ID",
      "Hospital",
      "Amount (INR)",
      "Date",
      "UTR / Reference",
      "Status",
    ],
    ...DISBURSEMENTS.map((d) => [
      d.applicationId,
      d.hospital,
      d.amount,
      formatDate(d.date),
      d.utr ?? "",
      DISBURSEMENT_STATUS_META[d.status].label,
    ]),
  ]

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Hospital Disbursements"
        description="All payouts are made directly to verified hospital accounts"
        action={
          <ExportActions fileName="hospital-disbursements" rows={exportRows} />
        }
      />
      <KpiGrid
        label="Disbursement totals"
        items={DISBURSEMENT_KPIS}
        className="min-[480px]:grid-cols-1 sm:grid-cols-3"
      />
      <DisbursementsTable items={DISBURSEMENTS} />
    </main>
  )
}
