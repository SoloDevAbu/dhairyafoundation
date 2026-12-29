import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { redirect } from "next/navigation"
import { IconDropletFilled, IconMessage2 } from "@tabler/icons-react"

import { LoginForm } from "@/components/login/login-form"
import { getErrorMessage } from "@/lib/api/error-messages"
import { safeNextPath } from "@/lib/auth/safe-redirect"
import { getSessionContext } from "@/lib/auth/session"
import { SITE } from "@/lib/site-content"

export const metadata: Metadata = {
  title: "Sign In",
  description:
    "Sign in to manage your donor availability, SMS blood alerts and emergency blood requests.",
  alternates: { canonical: "/login" },
  // Account pages add nothing for search; keep them out of the index.
  robots: { index: false, follow: true },
}

/** Free Unsplash photo (Unsplash License); swap for a real camp photo. */
const LOGIN_IMAGE = {
  src: "https://images.unsplash.com/photo-1615461066159-fea0960485d5",
  alt: "",
}

/** Messages for `?error=` set by pages that sent the user here. */
const LOGIN_ERRORS: Record<string, string> = {
  inactive: getErrorMessage("ACCOUNT_SUSPENDED"),
  profile: "We could not load your profile. Please sign in again.",
  signout:
    "You are signed out on this device, but we could not sign out your other devices. Sign in and try again.",
}

/**
 * Fits one screen with no page scroll: a split layout on desktop, and a
 * short photo strip above the form on phones and tablets.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>
}) {
  const params = await searchParams
  const next = safeNextPath(params.next)
  const error = typeof params.error === "string" ? params.error : undefined

  // Already signed in with an active account: go straight on.
  const session = await getSessionContext()
  if (
    session.status === "ok" &&
    session.context.account_status === "active" &&
    !error
  ) {
    redirect(next)
  }

  return (
    <main className="flex min-h-dvh flex-col bg-blush lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:overflow-hidden">
      <section
        aria-label={`About ${SITE.legalName}`}
        className="relative isolate overflow-hidden bg-charcoal text-white"
      >
        <Image
          src={LOGIN_IMAGE.src}
          alt={LOGIN_IMAGE.alt}
          fill
          preload
          sizes="(min-width: 1024px) 55vw, 100vw"
          className="-z-20 object-cover"
        />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-linear-to-b from-charcoal/80 via-charcoal/70 to-charcoal/90"
        />

        <div className="flex h-full flex-col gap-4 px-5 py-5 sm:px-8 lg:justify-between lg:px-12 lg:py-10 xl:px-16">
          <Link href="/" className="flex w-fit items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground lg:size-11">
              <IconDropletFilled className="size-5 lg:size-6" aria-hidden />
            </span>
            <span className="text-lg font-semibold tracking-tight lg:text-2xl">
              {SITE.name}
            </span>
          </Link>

          {/* Hidden on short phones (e.g. iPhone SE) so the form still fits. */}
          <div className="max-w-xl max-lg:[@media(max-height:740px)]:hidden">
            <p className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-1 text-xs font-semibold lg:text-sm">
              <IconMessage2 className="size-4" aria-hidden />
              SMS-Powered Donor Network
            </p>
            <p className="mt-3 text-xl leading-tight font-bold tracking-tight text-balance sm:text-2xl lg:mt-5 lg:text-5xl">
              One SMS can bring a donor to a bedside in minutes.
            </p>
            <p className="mt-4 hidden text-white/80 lg:block lg:text-lg">
              Sign in to manage your donor availability, SMS blood alerts, and
              emergency blood requests.
            </p>
          </div>

          <p className="hidden font-mono text-sm text-white/70 lg:block">
            24/7 Helpline:{" "}
            <a href={SITE.helplineHref} className="hover:text-white">
              {SITE.helpline}
            </a>{" "}
            · NBTC-Aligned
          </p>
        </div>
      </section>

      <div className="flex flex-1 items-start justify-center px-4 py-5 sm:items-center sm:px-6 lg:overflow-y-auto lg:py-8">
        <LoginForm
          next={next}
          initialError={error ? LOGIN_ERRORS[error] : undefined}
        />
      </div>
    </main>
  )
}
