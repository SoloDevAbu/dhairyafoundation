import type { Metadata } from "next"

import { CampsWorkspace } from "@/components/admin/camps/camps-workspace"
import { ADMIN_CAMPS } from "@/lib/admin-camps-content"

export const metadata: Metadata = {
  title: "Camps & Events",
  description:
    "Create and publish blood donation camps and events for the website.",
}

export default function AdminCampsPage() {
  // TODO(data): fetch camps from Supabase.
  const today = new Date().toISOString().slice(0, 10)
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <CampsWorkspace initialCamps={ADMIN_CAMPS} today={today} />
    </main>
  )
}
