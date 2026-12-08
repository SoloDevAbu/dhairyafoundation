import type { Metadata } from "next"

import { DonorsWorkspace } from "@/components/admin/donors/donors-workspace"
import { VERIFIED_DONORS } from "@/lib/admin-donors-content"

export const metadata: Metadata = {
  title: "Verified Donors Directory",
  description:
    "Verified blood donors with eligibility, availability and contact history.",
}

export default function DonorsPage() {
  // TODO(data): fetch the current page of verified donors from Supabase.
  const today = new Date().toISOString().slice(0, 10)
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <DonorsWorkspace donors={VERIFIED_DONORS} today={today} />
    </main>
  )
}
