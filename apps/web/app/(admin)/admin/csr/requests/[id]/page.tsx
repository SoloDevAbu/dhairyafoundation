import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { CsrRequestWorkspace } from "@/components/admin/csr/csr-request-workspace"
import { SectionHeader } from "@/components/admin/section-header"
import { getCsrRequest } from "@/lib/admin/csr"
import { formatCsrDate } from "@/lib/csr-content"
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
  const request = await getCsrRequest(decodeURIComponent(id))
  if (!request) notFound()
  if ("error" in request)
    return (
      <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
        <AdminLoadError />
      </main>
    )

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title={`${request.reference} · ${request.companyName}`}
        description={`Sent on ${formatCsrDate(request.createdAt)} by ${request.contactPerson}`}
      />
      <CsrRequestWorkspace key={request.reference} request={request} />
    </main>
  )
}
