import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { DonorsWorkspace } from "@/components/admin/blood/donors-workspace"
import { listDonors, parseBloodGroup } from "@/lib/admin/blood"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Donor Applications",
  description: "Verify new blood donors before they get emergency alerts.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

/**
 * Verification queue: unverified donors who are still available, oldest
 * first (W07 spec §4.3 — no separate application table).
 */
export default async function DonorApplicationsPage({
  searchParams,
}: PageProps<"/admin/donor-applications">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const bloodGroup = parseBloodGroup(one(params.group))

  const data = await listDonors({
    filter: "queue",
    query,
    bloodGroup,
    page,
    oldestFirst: true,
  })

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
          mode="queue"
          data={data}
          query={query}
          filter="queue"
          bloodGroup={bloodGroup}
          counts={null}
        />
      )}
    </main>
  )
}
