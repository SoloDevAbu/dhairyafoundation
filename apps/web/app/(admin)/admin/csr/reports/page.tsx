import type { Metadata } from "next"

import { AnnualReportsWorkspace } from "@/components/admin/csr/annual-reports-workspace"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { SectionHeader } from "@/components/admin/section-header"
import { ANNUAL_REPORTS } from "@/lib/csr-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Annual CSR Reports",
  description:
    "Upload and publish one CSR impact report PDF per financial year.",
}

export default async function CsrReportsPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Annual CSR Reports"
        description="One PDF per financial year covering all CSR events and projects of that year. Published years can be downloaded from the public CSR page."
      />
      <CsrSampleNote />
      <AnnualReportsWorkspace initial={ANNUAL_REPORTS} />
    </main>
  )
}
