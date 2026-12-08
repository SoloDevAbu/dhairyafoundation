import type { Metadata } from "next"

import { BloodRequestsWorkspace } from "@/components/admin/blood-requests/blood-requests-workspace"
import { SectionHeader } from "@/components/admin/section-header"
import { BLOOD_REQUESTS } from "@/lib/admin-blood-requests-content"

export const metadata: Metadata = {
  title: "Blood Requests",
  description: "Track blood requests from intake to fulfilment.",
}

export default function BloodRequestsPage() {
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader as="page" title="Blood Requests" />
      <BloodRequestsWorkspace requests={BLOOD_REQUESTS} />
    </main>
  )
}
