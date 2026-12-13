import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { RiderDetailHeader } from "@/components/admin/riders/rider-detail-header"
import { RiderProfileTabs } from "@/components/admin/riders/rider-profile-tabs"
import { RiderStats } from "@/components/admin/riders/rider-stats"
import { getRider, RIDERS } from "@/lib/admin-riders-content"

// TODO(data): switch to runtime params once riders come from Supabase.
export function generateStaticParams() {
  return RIDERS.map((r) => ({ id: r.id }))
}

export async function generateMetadata({
  params,
}: PageProps<"/admin/riders/[id]">): Promise<Metadata> {
  const { id } = await params
  const rider = getRider(id)
  return { title: rider ? `${rider.name} · ${rider.id}` : "Rider not found" }
}

export default async function RiderDetailPage({
  params,
}: PageProps<"/admin/riders/[id]">) {
  const { id } = await params
  const rider = getRider(id)
  if (!rider) notFound()

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <RiderDetailHeader rider={rider} />
      <RiderStats rider={rider} />
      <RiderProfileTabs rider={rider} />
    </main>
  )
}
