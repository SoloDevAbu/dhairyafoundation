import type { Metadata } from "next"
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
import { donorDetailValues, SAMPLE_DONOR } from "@/lib/profile-content"

export const metadata: Metadata = {
  title: "My Donor Profile",
  description:
    "Manage your donor details, availability, SMS blood alerts and donation history.",
  // A signed-in page: never index it.
  robots: { index: false, follow: false },
}

export default function ProfilePage() {
  // TODO(auth): read the signed-in donor; redirect to /login when signed out.
  const donor = SAMPLE_DONOR

  return (
    <TooltipProvider>
      <div className="flex min-h-dvh flex-col bg-blush">
        <AccountHeader className="max-w-6xl">
          <AccountMenu
            name={donor.fullName}
            phone={donor.phone}
            photo={donor.photo}
          />
        </AccountHeader>

        <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-6 px-4 py-6 sm:px-6 sm:py-8">
          <Alert className="border-tertiary/20 bg-tertiary-container/50 px-4 py-2.5 text-tertiary">
            <IconInfoCircle aria-hidden />
            <AlertDescription className="text-tertiary">
              Preview with sample data. Sign-in isn&apos;t connected yet, so
              changes show here but are not saved online.
            </AlertDescription>
          </Alert>

          <AccountDetailsProvider initialValues={donorDetailValues(donor)}>
            <ProfileHero donor={donor} />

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
