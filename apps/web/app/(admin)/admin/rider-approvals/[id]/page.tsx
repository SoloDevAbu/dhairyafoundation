import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { ApplicationReview } from "@/components/admin/rider-approvals/application-review"
import { getRiderApplication } from "@/lib/admin/riders"
import { getErrorMessage } from "@/lib/api/error-messages"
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

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {"error" in application ? (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {getErrorMessage("INTERNAL_ERROR")}
          </AlertDescription>
        </Alert>
      ) : (
        <ApplicationReview application={application} />
      )}
    </main>
  )
}
