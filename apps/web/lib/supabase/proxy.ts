import { createServerClient } from "@supabase/ssr"
import type { Database } from "@workspace/shared"
import { NextResponse, type NextRequest } from "next/server"

import {
  ADMIN_MAX_MS,
  ADMIN_SEEN_COOKIE,
  isAdminSessionExpired,
} from "@/lib/auth/admin-session"
import { getPublicEnv } from "@/lib/env"

import { COOKIE_OPTIONS } from "./cookie-options"

/**
 * Refreshes the Supabase auth session for an incoming request and returns the
 * response carrying any updated auth cookies. Used only by `apps/web/proxy.ts`.
 *
 * This is session upkeep only, including the admin time limits. It makes no
 * access decisions: admin checks happen on the server in the `(admin)` layout
 * and in every Server Action.
 */
export async function updateSession(request: NextRequest) {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
  let response = NextResponse.next({ request })

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value)
        }
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
        // Cache headers stop a CDN from caching a response that sets cookies.
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value)
        }
      },
    },
  })

  // Do not run code between creating the client and this call: it triggers
  // the token refresh that writes the new cookies above.
  const { data } = await supabase.auth.getClaims()

  // Optimistic only: no session at all on an admin page → sign-in. The
  // (admin) layout still makes the real role check on the server.
  const { pathname } = request.nextUrl
  const isAdminPage =
    pathname.startsWith("/admin") && !pathname.startsWith("/admin/login")
  if (!isAdminPage) return response

  const toLogin = (search: string) => {
    const url = request.nextUrl.clone()
    url.pathname = "/admin/login"
    url.search = search
    const redirect = NextResponse.redirect(url)
    // Keep any cookie changes (e.g. a cleared session) on the redirect.
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie)
    }
    return redirect
  }
  if (!data?.claims) return toLogin("")

  const now = Date.now()
  const seen = request.cookies.get(ADMIN_SEEN_COOKIE)?.value
  if (isAdminSessionExpired(data.claims, seen, now)) {
    // The limits are for admins only: a donor who opens /admin by mistake
    // keeps their session, and the layout turns them away.
    const { data: context } = await supabase.rpc("get_my_session_context")
    const role = (context as { role?: string } | null)?.role
    if (role !== "admin") return response
    await supabase.auth.signOut({ scope: "local" })
    return toLogin("?error=expired")
  }

  response.cookies.set(ADMIN_SEEN_COOKIE, String(now), {
    ...COOKIE_OPTIONS,
    httpOnly: true,
    sameSite: "lax",
    path: "/admin",
    maxAge: ADMIN_MAX_MS / 1000,
  })
  return response
}
