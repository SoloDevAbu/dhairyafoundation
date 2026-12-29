import "server-only"

import { cache } from "react"
import { cookies } from "next/headers"

import { createClient } from "@/lib/supabase/server"

import { checkAdmin, type AdminCheck } from "./admin-check"
import { ADMIN_SEEN_COOKIE, isAdminSessionExpired } from "./admin-session"
import { getSessionContext } from "./session"

export type { AdminCheck } from "./admin-check"

/**
 * Server-side admin check for the `(admin)` layout and every admin Server
 * Action. Layout checks alone do not protect actions, so each action calls
 * this again. Also applies the admin time limits, because a Server Action can
 * be called through a page that the proxy does not treat as admin.
 */
export const requireAdmin = cache(async (): Promise<AdminCheck> => {
  const check = checkAdmin(await getSessionContext())
  if (!check.ok) return check

  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const seen = (await cookies()).get(ADMIN_SEEN_COOKIE)?.value
  if (!data || isAdminSessionExpired(data.claims, seen, Date.now())) {
    return { ok: false, reason: "expired" }
  }
  return check
})
