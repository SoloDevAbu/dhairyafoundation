import type { Metadata } from "next"

import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { ServiceCitiesTable } from "@/components/admin/ambulance/service-cities-table"
import { SectionHeader } from "@/components/admin/section-header"
import { SERVICE_CITIES } from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Service Cities",
  description: "Cities where users can request an ambulance and drivers can serve.",
}

export default async function ServiceCitiesPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  // TODO(data): service_cities + driver_service_locations; admin_manage_service_city.
  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Service Cities"
        description="The pickup must fall inside exactly one active city. Its approved, opted-in drivers all receive the request."
      />
      <SampleDataNote />
      <ServiceCitiesTable initial={SERVICE_CITIES} />
    </main>
  )
}
