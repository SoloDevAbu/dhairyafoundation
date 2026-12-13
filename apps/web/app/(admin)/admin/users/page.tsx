import type { Metadata } from "next"

import { UsersWorkspace } from "@/components/admin/users/users-workspace"
import { REGISTERED_USERS } from "@/lib/admin-users-content"

export const metadata: Metadata = {
  title: "Registered Users",
  description:
    "Users registered on the website and ambulance app, with bookings and payments.",
}

export default function UsersPage() {
  // TODO(data): fetch the current page of users from Supabase.
  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <UsersWorkspace initialUsers={REGISTERED_USERS} />
    </main>
  )
}
