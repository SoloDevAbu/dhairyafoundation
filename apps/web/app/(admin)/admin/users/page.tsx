import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { ACCOUNT_STATUSES, type AccountStatus } from "@workspace/shared"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { UsersWorkspace } from "@/components/admin/users/users-workspace"
import { countUsersByStatus, listUsers } from "@/lib/admin/users"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Registered Users",
  description:
    "Users registered on the website and ambulance app, with account status.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    page?: string | string[]
    status?: string | string[]
  }>
}) {
  // The (admin) layout already checked this; the result is cached per request.
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const rawStatus = one(params.status)
  const status = ACCOUNT_STATUSES.includes(rawStatus as AccountStatus)
    ? (rawStatus as AccountStatus)
    : undefined

  const [data, counts] = await Promise.all([
    listUsers({ query, page, status }),
    countUsersByStatus(),
  ])

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {"error" in data ? (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {getErrorMessage("INTERNAL_ERROR")}
          </AlertDescription>
        </Alert>
      ) : (
        <UsersWorkspace
          data={data}
          query={query}
          status={status ?? null}
          counts={counts}
        />
      )}
    </main>
  )
}
