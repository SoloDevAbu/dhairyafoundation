import type { Metadata } from "next"
import Link from "next/link"

import { AccountHeader } from "@/components/account/account-header"
import { ForgotPasswordForm } from "@/components/login/forgot-password-form"
import { safeNextPath } from "@/lib/auth/safe-redirect"
import { LOGIN_HREF } from "@/lib/site-content"

export const metadata: Metadata = {
  title: "Reset Your Password",
  description:
    "Forgot your password? Get a 6-digit code by email and choose a new one.",
  alternates: { canonical: "/forgot-password" },
  // Account pages add nothing for search; keep them out of the index.
  robots: { index: false, follow: true },
}

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const next = safeNextPath((await searchParams).next)

  return (
    <div className="flex min-h-dvh flex-col bg-blush">
      <AccountHeader>
        <Link
          href={LOGIN_HREF}
          className="text-sm font-semibold whitespace-nowrap text-primary hover:underline"
        >
          Back to sign in
        </Link>
      </AccountHeader>

      <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-6 sm:py-12">
        <ForgotPasswordForm next={next} />
      </main>
    </div>
  )
}
