import type { Metadata } from "next"

import { RiderApprovalsWorkspace } from "@/components/admin/rider-approvals/rider-approvals-workspace"
import { RIDER_APPLICATIONS } from "@/lib/admin-rider-approvals-content"

export const metadata: Metadata = {
  title: "Rider Approvals",
  description:
    "Verify ambulance rider documents and registration fees before approval.",
}

export default function RiderApprovalsPage() {
  // TODO(data): fetch pending rider applications from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RiderApprovalsWorkspace initialApplications={RIDER_APPLICATIONS} />
    </main>
  )
}
