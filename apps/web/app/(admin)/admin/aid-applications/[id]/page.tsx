import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CaseHeader } from "@/components/admin/aid-case/case-header"
import { CaseTabs } from "@/components/admin/aid-case/case-tabs"
import { DuplicateAlert } from "@/components/admin/aid-case/duplicate-alert"
import { AID_APPLICATIONS } from "@/lib/admin-aid-applications-content"
import { getAidCase } from "@/lib/admin-aid-case-content"

// TODO(data): switch to runtime params once cases come from Supabase.
export function generateStaticParams() {
  return AID_APPLICATIONS.map((a) => ({ id: a.id }))
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/aid-applications/[id]">): Promise<Metadata> {
  const { id } = await params
  const aidCase = getAidCase(id)
  return {
    title: aidCase ? `${aidCase.id} · ${aidCase.patient}` : "Case not found",
  }
}

export default async function AidCasePage({
  params,
}: PageProps<"/admin/aid-applications/[id]">) {
  const { id } = await params
  const aidCase = getAidCase(id)
  if (!aidCase) notFound()

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <CaseHeader aidCase={aidCase} />
      {aidCase.duplicate ? <DuplicateAlert match={aidCase.duplicate} /> : null}
      <CaseTabs aidCase={aidCase} />
    </main>
  )
}
