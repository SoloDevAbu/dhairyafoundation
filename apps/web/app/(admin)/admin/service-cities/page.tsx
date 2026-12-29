import type { Metadata } from "next"
import { IconMapPin, IconPlus } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { CityFormDialog } from "@/components/admin/ambulance/city-form-dialog"
import { ServiceCitiesTable } from "@/components/admin/ambulance/service-cities-table"
import { SectionHeader } from "@/components/admin/section-header"
import { listServiceCities } from "@/lib/admin/coverage"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Service Cities",
  description:
    "Cities where users can request an ambulance and drivers can serve.",
}

export default async function ServiceCitiesPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const cities = await listServiceCities()
  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Service Cities"
        description="The pickup must fall inside exactly one active city. Its approved drivers with requests on all receive the request."
        action={
          <CityFormDialog
            key={Array.isArray(cities) ? cities.length : 0}
            trigger={
              <Button>
                <IconPlus data-icon="inline-start" aria-hidden />
                Add city
              </Button>
            }
          />
        }
      />
      {"error" in cities ? (
        <AdminLoadError />
      ) : cities.length === 0 ? (
        <AdminEmptyState
          icon={IconMapPin}
          title="No service cities yet"
          description="Add the first city so drivers can register for it."
        />
      ) : (
        <ServiceCitiesTable cities={cities} />
      )}
    </main>
  )
}
