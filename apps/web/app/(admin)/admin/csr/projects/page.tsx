import type { Metadata } from "next"

import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { CsrProjectsWorkspace } from "@/components/admin/csr/projects-workspace"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import { CSR_ITEMS, formatInrShort } from "@/lib/csr-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "CSR Projects & Events",
  description:
    "Create, edit and publish CSR projects and events companies can sponsor.",
}

export default async function CsrProjectsPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  // TODO(data): list CSR items from the CSR backend once it exists.
  const items = CSR_ITEMS
  const open = items.filter(
    (i) => i.status === "open" || i.status === "partly_funded"
  )
  const needed = open.reduce(
    (sum, i) => sum + Math.max(0, i.budgetInr - i.raisedInr),
    0
  )

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="CSR Projects & Events"
        description="What companies can sponsor. Published items appear on the public CSR page with budget and progress."
      />
      <CsrSampleNote />
      <KpiGrid
        label="CSR catalogue summary"
        className="lg:grid-cols-4"
        items={[
          {
            label: "Open for sponsors",
            value: String(open.length),
            note: "Projects and events",
            noteTone: "primary",
            icon: "clipboard",
          },
          {
            label: "Still needed",
            value: formatInrShort(needed),
            note: "Across open items",
            noteTone: "warning",
            icon: "currency",
          },
          {
            label: "Fully funded",
            value: String(items.filter((i) => i.status === "funded").length),
            note: "Running now",
            noteTone: "success",
            icon: "circle-check",
          },
          {
            label: "On website",
            value: String(items.filter((i) => i.published).length),
            note: `of ${items.length} items`,
            noteTone: "neutral",
            icon: "file-search",
          },
        ]}
      />
      <CsrProjectsWorkspace initial={items} />
    </main>
  )
}
