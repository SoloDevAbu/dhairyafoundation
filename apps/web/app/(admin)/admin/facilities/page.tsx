import type { Metadata } from "next"
import { IconPlus, IconStethoscope } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { FacilitiesTable } from "@/components/admin/ambulance/facilities-table"
import { FacilityFormDialog } from "@/components/admin/ambulance/facility-form-dialog"
import { SectionHeader } from "@/components/admin/section-header"
import { listFacilities } from "@/lib/admin/coverage"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Facilities",
  description: "Facility catalogue drivers declare and admins verify.",
}

export default async function FacilitiesPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const facilities = await listFacilities()
  return (
    <main className="mx-auto grid w-full max-w-5xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Ambulance Facilities"
        description="A category alone promises no equipment. Users see only facilities you verified on that ambulance."
        action={
          <FacilityFormDialog
            trigger={
              <Button>
                <IconPlus data-icon="inline-start" aria-hidden />
                Add facility
              </Button>
            }
          />
        }
      />
      {"error" in facilities ? (
        <AdminLoadError />
      ) : facilities.length === 0 ? (
        <AdminEmptyState
          icon={IconStethoscope}
          title="No facilities yet"
          description="Add oxygen, stretcher and other equipment drivers can declare."
        />
      ) : (
        <FacilitiesTable facilities={facilities} />
      )}
    </main>
  )
}
