import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { ApplicationsWorkspace } from "@/components/admin/rider-approvals/applications-workspace"
import {
  APPLICATION_FILTERS,
  countApplications,
  listRiderApplications,
  type ApplicationFilter,
} from "@/lib/admin/riders"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Rider Approvals",
  description:
    "Review ambulance rider applications and their documents before approval.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function RiderApprovalsPage({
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
  const raw = one(params.status)
  // Pending is what needs work, so it is the default view.
  const filter: ApplicationFilter = APPLICATION_FILTERS.includes(
    raw as ApplicationFilter
  )
    ? (raw as ApplicationFilter)
    : "pending"

  const [data, counts] = await Promise.all([
    listRiderApplications({ filter, query, page }),
    countApplications(),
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
        <ApplicationsWorkspace
          data={data}
          query={query}
          filter={filter}
          counts={counts}
        />
      )}
    </main>
  )
}
