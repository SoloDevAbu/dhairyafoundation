import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { DonorMatchingWorkspace } from "@/components/admin/blood/donor-matching-workspace"
import { parseBloodGroup, searchMatchingDonors } from "@/lib/admin/blood"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Donor Matching",
  description:
    "Find blood donors who can give now, by blood group and area, and call them.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function DonorMatchingPage({
  searchParams,
}: PageProps<"/admin/donor-matching">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const area = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const bloodGroup = parseBloodGroup(one(params.group))
  const verifiedOnly = one(params.verified) === "1"

  const data = await searchMatchingDonors({
    bloodGroup,
    area,
    onlyVerified: verifiedOnly,
    page,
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
        <DonorMatchingWorkspace
          data={data}
          area={area}
          bloodGroup={bloodGroup}
          verifiedOnly={verifiedOnly}
        />
      )}
    </main>
  )
}
