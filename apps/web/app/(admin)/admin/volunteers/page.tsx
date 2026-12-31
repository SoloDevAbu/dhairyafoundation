import type { Metadata } from "next"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { VolunteersWorkspace } from "@/components/admin/volunteers/volunteers-workspace"
import { listVolunteers } from "@/lib/admin/volunteers"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Volunteers",
  description: "Review volunteer applications from the website.",
}

export default async function VolunteersPage() {
  const check = await requireAdmin()
  if (!check.ok) return null

  const volunteers = await listVolunteers()

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-6 p-4 sm:p-6 lg:p-8">
      {"error" in volunteers ? (
        <AdminLoadError />
      ) : (
        <VolunteersWorkspace volunteers={volunteers} />
      )}
    </main>
  )
}
