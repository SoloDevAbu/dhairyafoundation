import type { Metadata } from "next"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { CampsWorkspace } from "@/components/admin/camps/camps-workspace"
import { listCamps } from "@/lib/admin/camps"
import { indiaDay } from "@/lib/admin/disbursement-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Camps & Events",
  description:
    "Create and publish blood donation camps and events for the website.",
}

export default async function AdminCampsPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const camps = await listCamps()

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {"error" in camps ? (
        <AdminLoadError />
      ) : (
        <CampsWorkspace camps={camps} today={indiaDay(new Date())} />
      )}
    </main>
  )
}
