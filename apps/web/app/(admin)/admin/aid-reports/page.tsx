import type { Metadata } from "next"
import { IconBuildingBank } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import {
  AdminFilterTabs,
  AdminListToolbar,
} from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { HospitalTotalsTable } from "@/components/admin/aid-reports/hospital-totals-table"
import { ReportDownloadsCard } from "@/components/admin/aid-reports/report-downloads-card"
import { formatValue } from "@/components/admin/format"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  aidReport,
  auditRows,
  donorRows,
  reportYears,
} from "@/lib/admin/aid-report-meta"
import { listAidReportCases } from "@/lib/admin/aid-reports"
import { indiaDay } from "@/lib/admin/disbursement-meta"
import { financialYearLabel } from "@/lib/admin/financial-year"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Medical Aid Reports & Audit",
  description: "Yearly medical aid totals and audit downloads.",
}

const PATH = "/admin/aid-reports"

const plural = (count: number, word: string) =>
  `${count} ${count === 1 ? word : `${word}s`}`

export default async function AidReportsPage({
  searchParams,
}: PageProps<"/admin/aid-reports">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { year: rawYear } = await searchParams
  const cases = await listAidReportCases()

  if ("error" in cases) {
    return (
      <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
        <AdminLoadError />
      </main>
    )
  }

  const years = reportYears(cases, indiaDay(new Date()))
  const year = years.find((y) => String(y) === rawYear) ?? years[0]!
  const report = aidReport(cases, year)
  const fileYear = financialYearLabel(year).toLowerCase().replace(" ", "-")

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Medical Aid Reports & Audit"
        description="Totals for one financial year (April to March), from the applications and payments recorded here."
      />
      <AdminListToolbar>
        <AdminFilterTabs
          label="Choose a financial year"
          tabs={years.map((y) => ({
            label: financialYearLabel(y),
            href: y === years[0] ? PATH : `${PATH}?year=${y}`,
            selected: y === year,
          }))}
        />
      </AdminListToolbar>
      <KpiGrid
        label={`Medical aid totals, ${report.yearLabel}`}
        className="lg:grid-cols-4"
        items={[
          {
            label: "Applications received",
            value: String(report.received),
            note: `${formatValue(report.requested, "inr")} requested`,
            noteTone: "neutral",
            icon: "clipboard",
            iconTone: "primary",
          },
          {
            label: "Approved",
            value: String(report.approved),
            note: `${report.undecided} still being checked`,
            noteTone: report.undecided ? "warning" : "neutral",
            icon: "circle-check",
            iconTone: "success",
          },
          {
            label: "Not approved",
            value: String(report.rejected),
            note: "Rejected by the committee",
            noteTone: "neutral",
            icon: "shield",
            iconTone: "neutral",
          },
          {
            label: "Paid to hospitals",
            value: formatValue(report.paidAmount, "inr"),
            note: plural(report.paidCases, "case"),
            noteTone: "success",
            icon: "building-bank",
            iconTone: "success",
            mono: true,
          },
        ]}
      />
      <p className="text-sm text-muted-foreground">
        Applications count in the year they were received. Payments count in the
        year the hospital was paid.
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section
          aria-labelledby="hospital-totals"
          className="grid min-w-0 gap-3"
        >
          <h2 id="hospital-totals" className="text-base font-semibold">
            Paid by hospital
          </h2>
          {report.hospitals.length === 0 ? (
            <AdminEmptyState
              icon={IconBuildingBank}
              title={`No hospital paid in ${report.yearLabel}`}
            />
          ) : (
            <HospitalTotalsTable items={report.hospitals} />
          )}
        </section>
        <ReportDownloadsCard
          reports={[
            {
              title: "Audit file",
              detail: `${plural(report.cases.length, "case")} with amounts, payment dates and UTR. No patient names or phone numbers.`,
              fileName: `medical-aid-audit-${fileYear}`,
              rows: auditRows(report),
            },
            {
              title: "Donor summary",
              detail: "Totals only. No single case or hospital is listed.",
              fileName: `medical-aid-donor-summary-${fileYear}`,
              rows: donorRows(report),
            },
          ]}
        />
      </div>
    </main>
  )
}
