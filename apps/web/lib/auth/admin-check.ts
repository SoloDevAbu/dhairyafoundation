import type { SessionContext } from "@workspace/shared"

/** Outcome of reading the session (see `getSessionContext`). */
export type SessionResult =
  | { status: "signed-out" }
  | { status: "ok"; context: SessionContext }
  /** Signed in, but the profile is missing or the call failed. */
  | { status: "error"; code: string }

export type AdminCheck =
  | { ok: true; context: SessionContext }
  | { ok: false; reason: "signed-out" | "forbidden" | "expired" }

/**
 * Pure decision: is this session an active admin? The role comes only from
 * `profiles.role` read on the server (never from `user_metadata`).
 */
export function checkAdmin(result: SessionResult): AdminCheck {
  if (result.status === "signed-out") return { ok: false, reason: "signed-out" }
  if (result.status === "error") return { ok: false, reason: "forbidden" }
  const { context } = result
  if (context.role !== "admin" || context.account_status !== "active") {
    return { ok: false, reason: "forbidden" }
  }
  return { ok: true, context }
}
