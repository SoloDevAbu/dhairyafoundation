import type { Metadata } from "next"
import { IconDownload, IconRosetteDiscountCheck } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { CaseStudiesCard } from "@/components/admin/aid-reports/case-studies-card"
import { FundUsageCard } from "@/components/admin/aid-reports/fund-usage-card"
import { ReportDownloadsCard } from "@/components/admin/aid-reports/report-downloads-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  AUDIT_REPORTS,
  CASE_STUDIES,
  FUND_USAGE,
} from "@/lib/admin-medical-aid-finance-content"

export const metadata: Metadata = {
  title: "Medical Aid Reports & Audit",
  description:
    "Fund utilization, anonymized impact stories and donor audit exports.",
}

export default function AidReportsPage() {
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Medical Aid Reports & Audit"
        description="Fund utilization, anonymized impact stories, and donor audit exports"
        action={
          // TODO(data): generate these packs server-side and stream the files.
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline">
              <IconDownload data-icon="inline-start" aria-hidden />
              Download Donor Report
            </Button>
            <Button type="button">
              <IconRosetteDiscountCheck data-icon="inline-start" aria-hidden />
              Download FY Audit Pack
            </Button>
          </div>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <FundUsageCard
          title="Fund Usage Breakdown (FY 2026-27)"
          items={FUND_USAGE}
        />
        <ReportDownloadsCard reports={AUDIT_REPORTS} />
      </div>

      <CaseStudiesCard studies={CASE_STUDIES} />
    </main>
  )
}
