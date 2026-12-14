import type { Metadata } from "next"
import Link from "next/link"
import { IconInfoCircle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Toaster } from "@workspace/ui/components/sonner"
import { TooltipProvider } from "@workspace/ui/components/tooltip"

import { AccountDetailsProvider } from "@/components/account/editable-details-card"
import { AccountHeader } from "@/components/account/account-header"
import { AccountMenu } from "@/components/account/account-menu"
import { DonationHistoryCard } from "@/components/profile/donation-history-card"
import { DonorStatusCard } from "@/components/profile/donor-status-card"
import { ProfileForm } from "@/components/profile/profile-form"
import { ProfileHero } from "@/components/profile/profile-hero"
import { QuickActionsCard } from "@/components/profile/quick-actions-card"
import { requireUser } from "@/lib/auth/session"
import { resolveAvatarUrl } from "@/lib/profile/avatar"
import { getMyDonorRecord } from "@/lib/profile/donor"
import { accountFromProfile, donorDetailValues } from "@/lib/profile-content"

export const metadata: Metadata = {
  title: "My Donor Profile",
  description:
    "Manage your donor details, availability, SMS blood alerts and donation history.",
  // A signed-in page: never index it.
  robots: { index: false, follow: false },
}

const RIDER_STATUS_LABEL: Record<string, string> = {
  pending: "under review",
  approved: "approved",
  rejected: "not approved",
  suspended: "suspended",
}

export default async function ProfilePage() {
  const { profile, rider } = await requireUser("/profile")
  const [photo, donorRecord] = await Promise.all([
    resolveAvatarUrl(profile.avatar_url),
    getMyDonorRecord(profile.id),
  ])
  const donor = accountFromProfile(profile, photo, donorRecord)

  return (
    <TooltipProvider>
      <div className="flex min-h-dvh flex-col bg-blush">
        <AccountHeader className="max-w-6xl">
          <AccountMenu
            name={donor.fullName || "My account"}
            phone={donor.phone}
            email={profile.email}
            photo={donor.photo}
          />
        </AccountHeader>

        <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-6 px-4 py-6 sm:px-6 sm:py-8">
          {donorRecord ? null : (
            <Alert className="border-tertiary/20 bg-tertiary-container/50 px-4 py-2.5 text-tertiary">
              <IconInfoCircle aria-hidden />
              <AlertDescription className="text-tertiary">
                <span>
                  Register as a blood donor to add your blood group and get
                  alerts when a patient near you needs help.{" "}
                  <Link
                    href="/become-donor"
                    className="font-semibold underline underline-offset-2"
                  >
                    Become a donor
                  </Link>
                </span>
              </AlertDescription>
            </Alert>
          )}

          {rider ? (
            <Alert className="px-4 py-2.5">
              <IconInfoCircle aria-hidden />
              <AlertDescription>
                Ambulance rider account:{" "}
                <span className="font-semibold">
                  {RIDER_STATUS_LABEL[rider.approval_status] ??
                    rider.approval_status}
                </span>
                . Manage rides in the Dhairya mobile app.
              </AlertDescription>
            </Alert>
          ) : null}

          <AccountDetailsProvider initialValues={donorDetailValues(donor)}>
            <ProfileHero donor={donor} userId={profile.id} />

            {/* Phones and tablets: one column. Desktop: status and quick
              actions move to a sticky right column. */}
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
              <ProfileForm />
              <aside
                aria-label="Donor status"
                className="grid items-start gap-6 md:grid-cols-2 xl:sticky xl:top-24 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:grid-cols-1"
              >
                <DonorStatusCard donor={donor} />
                <QuickActionsCard />
              </aside>
              <DonationHistoryCard donor={donor} />
            </div>
          </AccountDetailsProvider>
        </main>
      </div>
      <Toaster position="top-center" richColors />
    </TooltipProvider>
  )
}
