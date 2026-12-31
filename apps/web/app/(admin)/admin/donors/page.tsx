import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { DonorsWorkspace } from "@/components/admin/blood/donors-workspace"
import {
  countDonors,
  DONOR_FILTERS,
  listDonors,
  parseBloodGroup,
  type DonorFilter,
} from "@/lib/admin/blood"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Donors List",
  description:
    "Registered blood donors with verification, availability and the 90-day donation gap.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function DonorsPage({
  searchParams,
}: PageProps<"/admin/donors">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const bloodGroup = parseBloodGroup(one(params.group))
  const raw = one(params.status)
  const filter: DonorFilter = DONOR_FILTERS.includes(raw as DonorFilter)
    ? (raw as DonorFilter)
    : "all"

  const [data, counts] = await Promise.all([
    listDonors({ filter, query, bloodGroup, page }),
    countDonors(),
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
        <DonorsWorkspace
          mode="list"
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
