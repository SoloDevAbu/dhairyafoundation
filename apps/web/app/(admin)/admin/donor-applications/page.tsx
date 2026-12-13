import type { Metadata } from "next"

import { DonorApplicationsWorkspace } from "@/components/admin/donor-applications/donor-applications-workspace"
import { DONOR_APPLICATIONS } from "@/lib/admin-donor-applications-content"

export const metadata: Metadata = {
  title: "Donor Applications",
  description: "Review and verify new blood donor applications.",
}

export default function DonorApplicationsPage() {
  // TODO(data): fetch the current page of applications from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-6 p-4 sm:p-6 lg:p-8">
      <DonorApplicationsWorkspace initialApplications={DONOR_APPLICATIONS} />
    </main>
  )
}
