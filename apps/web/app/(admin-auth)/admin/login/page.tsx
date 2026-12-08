import type { Metadata } from "next"

import { AdminLoginForm } from "@/components/admin/auth/admin-login-form"

// Lives outside the (admin) group so the sidebar shell does not wrap it.
export const metadata: Metadata = {
  title: { absolute: "Admin Sign In | Dhairya Admin" },
  description: "Staff sign-in for the Dhairya Foundation operations console.",
  // Internal console: never index.
  robots: { index: false, follow: false },
}

export default function AdminLoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-4">
      <AdminLoginForm />
    </main>
  )
}
