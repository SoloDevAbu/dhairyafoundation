import { createBrowserClient } from "@supabase/ssr"
import type { Database } from "@workspace/shared"

import { getPublicEnv } from "@/lib/env"

import { COOKIE_OPTIONS } from "./cookie-options"

/**
 * Supabase client for Client Components (`"use client"`).
 *
 * Uses only the public anon key; the session lives in cookies so Server
 * Components and Server Actions see the same signed-in user.
 */
export function createClient() {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookieOptions: COOKIE_OPTIONS,
  })
}
