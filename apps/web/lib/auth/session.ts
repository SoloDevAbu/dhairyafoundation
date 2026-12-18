import "server-only"

import { cache } from "react"
import { redirect } from "next/navigation"
import { sessionContextSchema, type SessionContext } from "@workspace/shared"

import { parseRpcError } from "@/lib/api/rpc-error"
import { createClient } from "@/lib/supabase/server"

import type { SessionResult } from "./admin-check"

export type { SessionResult } from "./admin-check"

/**
 * The signed-in user's session context from `get_my_session_context()`,
 * verified with Supabase Auth (`getUser()`). Cached per request.
 */
export const getSessionContext = cache(async (): Promise<SessionResult> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { status: "signed-out" }

  const { data, error } = await supabase.rpc("get_my_session_context")
  if (error) {
    const parsed = parseRpcError(error)
    return { status: "error", code: parsed?.code ?? "INTERNAL_ERROR" }
  }

  const parsed = sessionContextSchema.safeParse(data)
  if (!parsed.success) return { status: "error", code: "INTERNAL_ERROR" }
  return { status: "ok", context: parsed.data }
})

/**
 * For signed-in pages: returns the session context, or redirects to sign-in
 * (keeping `next`). Inactive accounts and broken profiles go to sign-in with
 * an error so the user sees why.
 */
export async function requireUser(next: string): Promise<SessionContext> {
  const result = await getSessionContext()
  const back = `next=${encodeURIComponent(next)}`
  if (result.status === "signed-out") redirect(`/login?${back}`)
  if (result.status === "error") redirect(`/login?error=profile&${back}`)
  if (result.context.account_status !== "active") {
    redirect(`/login?error=inactive&${back}`)
  }
  return result.context
}
