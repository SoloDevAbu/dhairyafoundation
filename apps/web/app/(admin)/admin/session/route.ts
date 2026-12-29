import { requireAdmin } from "@/lib/auth/require-admin"

/**
 * Called while an admin is working on a page without loading anything (such
 * as a long form). The proxy records the visit, so the session stays open.
 */
export async function GET() {
  const check = await requireAdmin()
  return new Response(null, {
    status: check.ok ? 204 : 401,
    headers: { "Cache-Control": "no-store" },
  })
}
