import type { Metadata } from "next"

import { VolunteersWorkspace } from "@/components/admin/volunteers/volunteers-workspace"
import { VOLUNTEER_APPLICATIONS } from "@/lib/admin-volunteers-content"

export const metadata: Metadata = {
  title: "Volunteers",
  description: "Review volunteer applications and send certificates.",
}

export default function VolunteersPage() {
  // TODO(data): fetch volunteer applications from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-6 p-4 sm:p-6 lg:p-8">
      <VolunteersWorkspace initialVolunteers={VOLUNTEER_APPLICATIONS} />
    </main>
  )
}
