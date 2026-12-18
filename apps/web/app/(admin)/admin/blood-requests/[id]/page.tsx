import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { MatchingDonors } from "@/components/admin/blood/matching-donors"
import { RequestDetail } from "@/components/admin/blood/request-detail"
import { getBloodRequest, searchMatchingDonors } from "@/lib/admin/blood"
import { requireAdmin } from "@/lib/auth/require-admin"
import { formatBloodGroup } from "@/lib/blood-meta"

export async function generateMetadata({
  params,
}: PageProps<"/admin/blood-requests/[id]">): Promise<Metadata> {
  const { id } = await params
  const request = await getBloodRequest(id)
  return {
    title: request
      ? `${formatBloodGroup(request.bloodGroup)} · ${request.patientName}`
      : "Request not found",
  }
}

export default async function BloodRequestPage({
  params,
}: PageProps<"/admin/blood-requests/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const request = await getBloodRequest(id)
  if (!request) notFound()

  const matches = await searchMatchingDonors({
    bloodGroup: request.bloodGroup,
    pageSize: 10,
  })

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RequestDetail request={request}>
        <MatchingDonors
          bloodGroup={request.bloodGroup}
          donors={"error" in matches ? [] : matches.rows}
          total={"error" in matches ? 0 : matches.total}
          failed={"error" in matches}
        />
      </RequestDetail>
    </main>
  )
}
