import type { Metadata } from "next"
import Link from "next/link"

import { Button } from "@workspace/ui/components/button"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { SectionHeader } from "@/components/admin/section-header"
import { IntakeModeCard } from "@/components/admin/settings/intake-mode-card"
import { SettingsSectionForm } from "@/components/admin/settings/settings-section-form"
import { formatDateTime } from "@/lib/admin/rider-meta"
import {
  countOpenLegacyBookings,
  getServiceSettings,
} from "@/lib/admin/settings"
import { SETTINGS_SECTIONS } from "@/lib/admin/settings-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Settings",
  description: "Commission, ambulance booking and donation settings.",
}

export default async function SettingsPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const [settings, openLegacyBookings] = await Promise.all([
    getServiceSettings(),
    countOpenLegacyBookings(),
  ])

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Settings"
        description={
          settings
            ? `Last changed ${formatDateTime(settings.updatedAt)}${settings.updatedBy ? ` by ${settings.updatedBy}` : ""}. Every change is saved in Activity Logs.`
            : "Commission, ambulance booking and donation settings."
        }
        action={
          <Button asChild variant="outline">
            <Link href="/admin/audit-logs?type=service_settings.updated">
              View changes
            </Link>
          </Button>
        }
      />
      {settings ? (
        <>
          <IntakeModeCard
            current={settings.intakeMode}
            openLegacyBookings={openLegacyBookings}
          />
          {SETTINGS_SECTIONS.map((section) => (
            <SettingsSectionForm
              key={section.id}
              sectionId={section.id}
              saved={settings.values}
            />
          ))}
        </>
      ) : (
        <AdminLoadError />
      )}
    </main>
  )
}
