import type { Metadata } from "next"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { SectionHeader } from "@/components/admin/section-header"
import { IntakeModeRow } from "@/components/admin/settings/intake-mode-row"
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
    <main className="mx-auto grid w-full max-w-3xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Settings"
        description={
          settings
            ? `Last changed ${formatDateTime(settings.updatedAt)}${settings.updatedBy ? ` by ${settings.updatedBy}` : ""}.`
            : undefined
        }
      />
      {settings ? (
        <>
          {SETTINGS_SECTIONS.map((section) => (
            <SettingsSectionForm
              key={section.id}
              sectionId={section.id}
              saved={settings.values}
            >
              {section.id === "ambulance" ? (
                <IntakeModeRow
                  current={settings.intakeMode}
                  openLegacyBookings={openLegacyBookings}
                />
              ) : null}
            </SettingsSectionForm>
          ))}
        </>
      ) : (
        <AdminLoadError />
      )}
    </main>
  )
}
