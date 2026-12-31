import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { EnquiriesWorkspace } from "@/components/admin/blood/enquiries-workspace"
import {
  countEnquiries,
  ENQUIRY_FILTERS,
  listEnquiries,
  type EnquiryFilter,
} from "@/lib/admin/blood"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Enquiries",
  description: "Contact form messages from the website.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function EnquiriesPage({
  searchParams,
}: PageProps<"/admin/enquiries">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const page = Number(one(params.page) ?? 1) || 1
  const raw = one(params.status)
  const filter: EnquiryFilter = ENQUIRY_FILTERS.includes(raw as EnquiryFilter)
    ? (raw as EnquiryFilter)
    : "open"

  const [data, counts] = await Promise.all([
    listEnquiries({ filter, query, page }),
    countEnquiries(),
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
        <EnquiriesWorkspace
          data={data}
          query={query}
          filter={filter}
          counts={counts}
        />
      )}
    </main>
  )
}
