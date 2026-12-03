import type { Metadata } from "next"
import Link from "next/link"

import { AccountHeader } from "@/components/account/account-header"
import { SignupForm } from "@/components/signup/signup-form"
import { LOGIN_HREF } from "@/lib/site-content"

export const metadata: Metadata = {
  title: "Create Your Donor Account",
  description:
    "Create a free donor account to get SMS alerts when someone near you needs your blood group.",
  alternates: { canonical: "/signup" },
  // Account pages add nothing for search; /become-donor is the indexed page.
  robots: { index: false, follow: true },
}

export default function SignupPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-blush">
      <AccountHeader>
        <p className="text-right text-sm">
          <span className="hidden text-muted-foreground sm:inline">
            Already have an account?{" "}
          </span>
          <Link
            href={LOGIN_HREF}
            className="font-semibold whitespace-nowrap text-primary hover:underline"
          >
            Sign in
          </Link>
        </p>
      </AccountHeader>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Create Your Donor Account
        </h1>
        <p className="mt-3 text-muted-foreground sm:text-lg">
          All fields are mandatory unless marked optional. Receive instant SMS
          alerts when someone near you needs your blood group.
        </p>
        <div className="mt-6 sm:mt-8">
          <SignupForm />
        </div>
      </main>
    </div>
  )
}
