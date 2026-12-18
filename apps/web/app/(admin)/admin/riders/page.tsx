import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { RidersWorkspace } from "@/components/admin/riders/riders-workspace"
import {
  countRiders,
  listRiders,
  RIDER_FILTERS,
  type RiderFilter,
} from "@/lib/admin/riders"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Riders",
  description:
    "Ambulance drivers with vehicles, approval status, availability and dues.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function RidersPage({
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
  const filter: RiderFilter = RIDER_FILTERS.includes(raw as RiderFilter)
    ? (raw as RiderFilter)
    : "all"

  const [data, counts] = await Promise.all([
    listRiders({ filter, query, page }),
    countRiders(),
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
        <RidersWorkspace
          data={data}
          query={query}
          filter={filter}
          counts={counts}
        />
      )}
    </main>
  )
}
