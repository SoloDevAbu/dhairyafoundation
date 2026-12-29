import "server-only"

import { createServerClient } from "@supabase/ssr"
import type { Database } from "@workspace/shared"
import { cookies } from "next/headers"

import { getPublicEnv } from "@/lib/env"

import { COOKIE_OPTIONS } from "./cookie-options"

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 *
 * Create a new client per request (never share one between requests). For
 * authorization decisions call `supabase.auth.getUser()`, which verifies the
 * session with Supabase Auth, instead of trusting `getSession()`.
 */
export async function createClient() {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
  const cookieStore = await cookies()

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookieOptions: COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Server Components cannot set cookies. The proxy (`proxy.ts`)
          // refreshes the session on every request, so this is safe to ignore.
        }
      },
    },
  })
}
