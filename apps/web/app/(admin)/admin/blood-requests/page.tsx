import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { BloodRequestsWorkspace } from "@/components/admin/blood/blood-requests-workspace"
import {
  countBloodRequests,
  listBloodRequests,
  parseBloodGroup,
  REQUEST_FILTERS,
  type RequestFilter,
} from "@/lib/admin/blood"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Blood Requests",
  description: "Track blood requests from intake to fulfilment.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function BloodRequestsPage({
  searchParams,
}: PageProps<"/admin/blood-requests">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const bloodGroup = parseBloodGroup(one(params.group))
  const raw = one(params.status)
  const filter: RequestFilter = REQUEST_FILTERS.includes(raw as RequestFilter)
    ? (raw as RequestFilter)
    : "active"

  const [data, counts] = await Promise.all([
    listBloodRequests({ filter, query, bloodGroup, page }),
    countBloodRequests(),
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
        <BloodRequestsWorkspace
          data={data}
          query={query}
          filter={filter}
          bloodGroup={bloodGroup}
          counts={counts}
        />
      )}
    </main>
  )
}
