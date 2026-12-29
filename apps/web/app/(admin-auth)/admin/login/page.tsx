import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AdminLoginForm } from "@/components/admin/auth/admin-login-form"
import { requireAdmin } from "@/lib/auth/require-admin"

// Lives outside the (admin) group so the sidebar shell does not wrap it.
export const metadata: Metadata = {
  title: { absolute: "Admin Sign In | Dhairya Admin" },
  description: "Staff sign-in for the Dhairya Foundation operations console.",
  // Internal console: never index.
  robots: { index: false, follow: false },
}

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  const { error } = await searchParams
  // An admin who is already signed in goes straight to the console.
  if ((await requireAdmin()).ok) redirect("/admin")

  return (
    <main className="grid min-h-dvh place-items-center bg-background p-4">
      <AdminLoginForm
        initialError={
          error === "forbidden"
            ? "This account cannot open the admin portal. Sign in with a staff account."
            : error === "expired"
              ? "You were signed out to keep the admin portal safe. Please sign in again."
              : undefined
        }
      />
    </main>
  )
}
