import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { UserDetailView } from "@/components/admin/users/user-detail-view"
import { getUserDetail } from "@/lib/admin/users"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "User Details",
  description: "Account details and access for one registered user.",
}

export default async function UserDetailPage({
  params,
}: PageProps<"/admin/users/[id]">) {
  // The (admin) layout already checked this; the result is cached per request.
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const user = await getUserDetail(id)
  if (user === null) notFound()

  return (
    <main className="mx-auto grid w-full max-w-6xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {"error" in user ? (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {getErrorMessage("INTERNAL_ERROR")}
          </AlertDescription>
        </Alert>
      ) : (
        <UserDetailView
          user={user}
          isSelf={user.id === check.context.profile.id}
        />
      )}
    </main>
  )
}
