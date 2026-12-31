import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { CaseHeader } from "@/components/admin/aid-case/case-header"
import { CaseTabs } from "@/components/admin/aid-case/case-tabs"
import { DuplicateAlert } from "@/components/admin/aid-case/duplicate-alert"
import { getAidCase } from "@/lib/admin/aid"
import { CASE_TABS, type CaseTab } from "@/lib/admin/aid-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export async function generateMetadata({
  params,
}: PageProps<"/admin/aid-applications/[id]">): Promise<Metadata> {
  const { id } = await params
  const aidCase = await getAidCase(id)
  return {
    title: aidCase
      ? `${aidCase.reference} · ${aidCase.patient}`
      : "Case not found",
  }
}

export default async function AidCasePage({
  params,
  searchParams,
}: PageProps<"/admin/aid-applications/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const aidCase = await getAidCase(id)
  if (!aidCase) notFound()

  const { tab } = await searchParams
  const initialTab = CASE_TABS.includes(tab as CaseTab)
    ? (tab as CaseTab)
    : "overview"

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <CaseHeader aidCase={aidCase} />
      {aidCase.duplicates.length > 0 ? (
        <DuplicateAlert matches={aidCase.duplicates} />
      ) : null}
      <CaseTabs aidCase={aidCase} initialTab={initialTab} />
    </main>
  )
}
