import type { Metadata } from "next"

import { EligibleDonorSearch } from "@/components/admin/donor-outreach/eligible-donor-search"
import { OutreachLogTable } from "@/components/admin/donor-outreach/outreach-log-table"
import { SectionHeader } from "@/components/admin/section-header"
import {
  DONORS_CONTACTED_TODAY,
  MATCH_DONORS,
  OUTREACH_LOG,
} from "@/lib/admin-donor-outreach-content"

export const metadata: Metadata = {
  title: "Donor Matching & Outreach",
  description:
    "Find eligible blood donors by city and group, and track outreach calls and messages.",
}

export default function DonorMatchingPage() {
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader as="page" title="Donor Matching & Outreach" />
      <EligibleDonorSearch
        donors={MATCH_DONORS}
        defaultQuery={{ city: "Yavatmal", group: "O-" }}
      />
      <OutreachLogTable
        title="Outreach Calls & Messages Log"
        summary={`Today: ${DONORS_CONTACTED_TODAY} Donors Contacted`}
        items={OUTREACH_LOG}
      />
    </main>
  )
}
