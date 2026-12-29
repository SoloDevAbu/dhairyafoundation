import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { DriverV2EligibilityCard } from "@/components/admin/riders/driver-v2-eligibility"
import { RiderDetailHeader } from "@/components/admin/riders/rider-detail-header"
import { RiderEligibility } from "@/components/admin/riders/rider-eligibility"
import { RiderProfileTabs } from "@/components/admin/riders/rider-profile-tabs"
import { RiderStats } from "@/components/admin/riders/rider-stats"
import { getRiderRatings } from "@/lib/admin/feedback"
import { getRiderDues } from "@/lib/admin/rider-dues"
import { getRiderDetail } from "@/lib/admin/riders"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"
import { resolveAvatarUrl } from "@/lib/profile/avatar"

export const metadata: Metadata = {
  title: "Rider Profile",
  description: "Rider details, documents, dispatch checks and dues.",
}

export default async function RiderDetailPage({
  params,
}: PageProps<"/admin/riders/[id]">) {
  // The (admin) layout already checked this; the result is cached per request.
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const rider = await getRiderDetail(id)
  if (rider === null) notFound()

  if ("error" in rider) {
    return (
      <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {getErrorMessage("INTERNAL_ERROR")}
          </AlertDescription>
        </Alert>
      </main>
    )
  }

  const [avatarUrl, dues, ratings] = await Promise.all([
    resolveAvatarUrl(rider.avatarPath),
    getRiderDues(rider.id),
    getRiderRatings(rider.id),
  ])

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RiderDetailHeader rider={rider} avatarUrl={avatarUrl} />
      <RiderStats rider={rider} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <RiderProfileTabs rider={rider} dues={dues} ratings={ratings} />
        {rider.ambulance && rider.v2Eligibility ? (
          <DriverV2EligibilityCard eligibility={rider.v2Eligibility} />
        ) : (
          <RiderEligibility eligibility={rider.eligibility} />
        )}
      </div>
    </main>
  )
}
