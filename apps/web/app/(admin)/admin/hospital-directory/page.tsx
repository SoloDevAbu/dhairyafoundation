import type { Metadata } from "next"
import { IconPlus } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { HospitalDirectoryTable } from "@/components/admin/hospitals/hospital-directory-table"
import { SectionHeader } from "@/components/admin/section-header"
import { PARTNER_HOSPITALS } from "@/lib/admin-medical-aid-finance-content"

export const metadata: Metadata = {
  title: "Verified Hospital Directory",
  description:
    "Partner hospitals, billing coordinators and verified bank accounts.",
}

export default function HospitalDirectoryPage() {
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Verified Hospital Directory"
        description="Billing coordinators, verified bank accounts, and cumulative aid paid"
        action={
          // TODO(admin): open the partner-hospital onboarding form.
          <Button type="button" size="lg">
            <IconPlus data-icon="inline-start" aria-hidden />
            Add Partner Hospital
          </Button>
        }
      />
      <HospitalDirectoryTable items={PARTNER_HOSPITALS} />
    </main>
  )
}
