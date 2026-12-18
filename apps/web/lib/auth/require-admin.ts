import "server-only"

import { checkAdmin, type AdminCheck } from "./admin-check"
import { getSessionContext } from "./session"

export type { AdminCheck } from "./admin-check"

/**
 * Server-side admin check for the `(admin)` layout and every admin Server
 * Action. Layout checks alone do not protect actions, so each action calls
 * this again.
 */
export async function requireAdmin(): Promise<AdminCheck> {
  return checkAdmin(await getSessionContext())
}
