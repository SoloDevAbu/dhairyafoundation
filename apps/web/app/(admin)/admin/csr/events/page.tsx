import type { Metadata } from "next"

import { CompletedEventsWorkspace } from "@/components/admin/csr/completed-events-workspace"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { SectionHeader } from "@/components/admin/section-header"
import { COMPLETED_CSR_EVENTS } from "@/lib/csr-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Completed CSR Events",
  description:
    "Publish completed CSR events with photos and impact reports to the website.",
}

export default async function CsrEventsPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Completed CSR Events"
        description="Add photos and the impact report, then publish the event to the Impact section of the public CSR page."
      />
      <CsrSampleNote />
      <CompletedEventsWorkspace initial={COMPLETED_CSR_EVENTS} />
    </main>
  )
}
