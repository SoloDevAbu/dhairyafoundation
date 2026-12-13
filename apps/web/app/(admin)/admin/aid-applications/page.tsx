import type { Metadata } from "next"

import { AidApplicationsWorkspace } from "@/components/admin/aid-applications/aid-applications-workspace"
import { AID_APPLICATIONS } from "@/lib/admin-aid-applications-content"

export const metadata: Metadata = {
  title: "Medical Aid Applications",
  description:
    "Verify documents, route to committee, and disburse medical aid to hospitals.",
}

export default function AidApplicationsPage() {
  // TODO(data): fetch the current page of applications from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <AidApplicationsWorkspace applications={AID_APPLICATIONS} />
    </main>
  )
}
