import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CsrRequestWorkspace } from "@/components/admin/csr/csr-request-workspace"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { SectionHeader } from "@/components/admin/section-header"
import { formatCsrDate } from "@/lib/csr-content"
import { CSR_REQUESTS } from "@/lib/csr-requests"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "CSR Request Details",
  description: "Review a company CSR request and record its donation.",
}

export default async function CsrRequestDetailPage({
  params,
}: PageProps<"/admin/csr/requests/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  // TODO(data): fetch the CSR request by its reference.
  const request = CSR_REQUESTS.find(
    (r) => r.reference === decodeURIComponent(id)
  )
  if (!request) notFound()

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title={`${request.reference} · ${request.companyName}`}
        description={`Sent on ${formatCsrDate(request.createdAt)} by ${request.contactPerson}`}
      />
      <CsrSampleNote />
      <CsrRequestWorkspace key={request.reference} initial={request} />
    </main>
  )
}
