import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { RequestDetailWorkspace } from "@/components/admin/blood-request/request-detail-workspace"
import {
  BLOOD_REQUESTS,
  getBloodRequest,
} from "@/lib/admin-blood-requests-content"

// TODO(data): switch to runtime params once requests come from Supabase.
export function generateStaticParams() {
  return BLOOD_REQUESTS.map((r) => ({ id: r.id }))
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/blood-requests/[id]">): Promise<Metadata> {
  const { id } = await params
  const request = getBloodRequest(id)
  return {
    title: request ? `${request.id} · ${request.patient}` : "Request not found",
  }
}

export default async function BloodRequestPage({
  params,
}: PageProps<"/admin/blood-requests/[id]">) {
  const { id } = await params
  const request = getBloodRequest(id)
  if (!request) notFound()

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RequestDetailWorkspace request={request} />
    </main>
  )
}
