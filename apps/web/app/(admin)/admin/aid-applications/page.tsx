import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { AidApplicationsWorkspace } from "@/components/admin/aid-applications/aid-applications-workspace"
import {
  countAidApplications,
  listAidApplications,
  parseAidFilter,
  parseAidUrgency,
} from "@/lib/admin/aid"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Medical Aid Applications",
  description:
    "Verify documents, route to committee, and disburse medical aid to hospitals.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function AidApplicationsPage({
  searchParams,
}: PageProps<"/admin/aid-applications">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const urgency = parseAidUrgency(one(params.urgency))
  const filter = parseAidFilter(one(params.status))

  const [data, counts] = await Promise.all([
    listAidApplications({ filter, query, urgency, page }),
    countAidApplications(),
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
        <AidApplicationsWorkspace
          data={data}
          query={query}
          filter={filter}
          urgency={urgency}
          counts={counts}
        />
      )}
    </main>
  )
}
