import type { Metadata } from "next"

import { FacilitiesTable } from "@/components/admin/ambulance/facilities-table"
import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { SectionHeader } from "@/components/admin/section-header"
import { FACILITIES } from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Facilities",
  description: "Facility catalogue drivers declare and admins verify.",
}

export default async function FacilitiesPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  // TODO(data): ambulance_facilities; admin_manage_facility.
  return (
    <main className="mx-auto grid w-full max-w-5xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Ambulance Facilities"
        description="A category alone promises no equipment. Users see only facilities you verified on that ambulance."
      />
      <SampleDataNote />
      <FacilitiesTable initial={FACILITIES} />
    </main>
  )
}
