import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { ApplicationReview } from "@/components/admin/rider-approvals/application-review"
import { DriverReviewPage } from "@/components/admin/rider-approvals/driver-review"
import { getDriverReview } from "@/lib/admin/driver-review"
import { getRiderApplication } from "@/lib/admin/riders"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Review Rider Application",
  description: "Check a rider's documents and approve or reject them.",
}

export default async function RiderApplicationPage({
  params,
}: PageProps<"/admin/rider-approvals/[id]">) {
  // The (admin) layout already checked this; the result is cached per request.
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const application = await getRiderApplication(id)
  if (application === null) notFound()
  const review =
    !("error" in application) && application.isV2
      ? await getDriverReview(id)
      : null

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {"error" in application || (review && "error" in review) ? (
        <AdminLoadError />
      ) : review ? (
        <DriverReviewPage application={application} review={review} />
      ) : (
        <ApplicationReview application={application} />
      )}
    </main>
  )
}
