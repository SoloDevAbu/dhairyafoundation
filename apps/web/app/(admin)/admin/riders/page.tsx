import type { Metadata } from "next"

import { RidersWorkspace } from "@/components/admin/riders/riders-workspace"
import { RIDERS } from "@/lib/admin-riders-content"

export const metadata: Metadata = {
  title: "Ambulance Riders",
  description:
    "Ambulance drivers with vehicles, documents, trips, earnings and approval status.",
}

export default function RidersPage() {
  // TODO(data): fetch the current page of riders from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RidersWorkspace riders={RIDERS} />
    </main>
  )
}
