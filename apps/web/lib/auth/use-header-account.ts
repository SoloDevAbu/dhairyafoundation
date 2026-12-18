"use client"

import * as React from "react"

import { nationalPhone } from "@/lib/profile-content"
import { createClient } from "@/lib/supabase/client"

export type HeaderAccount = {
  name: string
  /** 10-digit Indian mobile, or empty. */
  phone: string
  email: string | null
  photo: string | null
}

export type HeaderAccountState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; account: HeaderAccount }

const SIGNED_URL_TTL_SECONDS = 60 * 60
/** Reuse a signed avatar URL until it is this close to expiring. */
const SIGNED_URL_RENEW_MS = 5 * 60 * 1000

/*
 * Every public page renders its own <SiteHeader />, so the header mounts again
 * on each client-side navigation (only layouts keep their state, see Next.js
 * "Layouts and Pages"). Without a cache it restarts in "loading", so the
 * avatar vanished for the seconds it took to refetch. This module lives for
 * the whole browser tab, so the last known account is shown at once and only
 * refreshed in the background (stale-while-revalidate). Browser only: the
 * server never fills it.
 */
let lastState: HeaderAccountState | null = null
let lastAvatar: { path: string; url: string; expiresAt: number } | null = null

function remember(state: HeaderAccountState) {
  lastState = state
  if (state.status === "signed-out") lastAvatar = null
  return state
}

const sameState = (a: HeaderAccountState, b: HeaderAccountState) =>
  JSON.stringify(a) === JSON.stringify(b)

/**
 * Who is signed in, for the public site header only (display, never access
 * control). Runs in the browser so public pages stay static: it reads the
 * session from the cookie, then the user's own `profiles` row (allowed by RLS).
 */
export function useHeaderAccount(): HeaderAccountState {
  const [state, setState] = React.useState<HeaderAccountState>(
    () => lastState ?? { status: "loading" }
  )

  React.useEffect(() => {
    const supabase = createClient()
    let cancelled = false

    const update = (next: HeaderAccountState) => {
      remember(next)
      if (!cancelled) {
        setState((prev) => (sameState(prev, next) ? prev : next))
      }
    }

    async function signedAvatarUrl(path: string | null) {
      if (!path) return null
      if (path.startsWith("https://")) return path
      if (
        lastAvatar?.path === path &&
        lastAvatar.expiresAt - Date.now() > SIGNED_URL_RENEW_MS
      ) {
        // Same URL as before, so the browser shows the cached image instantly.
        return lastAvatar.url
      }
      const { data } = await supabase.storage
        .from("avatars")
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
      if (!data?.signedUrl) return null
      lastAvatar = {
        path,
        url: data.signedUrl,
        expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
      }
      return data.signedUrl
    }

    async function load() {
      // getClaims() checks the session JWT without the extra Auth round trip
      // that getUser() makes on every page.
      const { data: claimsData } = await supabase.auth.getClaims()
      const userId = claimsData?.claims.sub
      if (!userId) {
        update({ status: "signed-out" })
        return
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, email, phone, avatar_url")
        .eq("id", userId)
        .maybeSingle()

      const photo = await signedAvatarUrl(profile?.avatar_url ?? null)
      const claimEmail = claimsData.claims.email
      update({
        status: "signed-in",
        account: {
          name: profile?.full_name?.trim() || "My account",
          phone: nationalPhone(profile?.phone ?? null),
          email:
            profile?.email ??
            (typeof claimEmail === "string" ? claimEmail : null),
          photo,
        },
      })
    }

    load().catch(() => {
      // Keep what is on screen if a background refresh fails.
      if (!lastState || lastState.status === "loading") {
        update({ status: "signed-out" })
      }
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") update({ status: "signed-out" })
      else if (event === "USER_UPDATED") void load()
    })

    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [])

  return state
}
