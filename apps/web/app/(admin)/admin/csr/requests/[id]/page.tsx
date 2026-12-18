import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CsrRequestWorkspace } from "@/components/admin/csr/csr-request-workspace"
import { CsrSampleNote } from "@/components/admin/csr/csr-sample-note"
import { SectionHeader } from "@/components/admin/section-header"
import { CSR_REQUESTS, csrItemTitle, formatCsrDate } from "@/lib/csr-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "CSR Request Details",
  description: "Review a company CSR request, its agreement, funding and reports.",
}

export default async function CsrRequestDetailPage({ params }: PageProps<"/admin/csr/requests/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  // TODO(data): fetch the CSR request and partnership record by id.
  const request = CSR_REQUESTS.find((r) => r.id === decodeURIComponent(id))
  if (!request) notFound()

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title={`${request.id} · ${request.company}`}
        description={`Received ${formatCsrDate(request.createdAt)} from ${request.contactPerson}`}
      />
      <CsrSampleNote />
      <CsrRequestWorkspace
        key={request.id}
        initial={request}
        itemTitle={request.itemId === "general" ? "General CSR grant" : csrItemTitle(request.itemId)}
      />
    </main>
  )
}
