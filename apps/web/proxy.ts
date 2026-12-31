import type { NextRequest } from "next/server"

import { updateSession } from "@/lib/supabase/proxy"

/**
 * Next.js 16 Proxy (formerly Middleware): keeps the Supabase session cookie
 * fresh on every page request, and sends visitors with no session away from
 * `/admin/**` (optimistic only). The real access checks live in the `(admin)`
 * layout and in every admin Server Action (`requireAdmin()`).
 */
export async function proxy(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: [
    // Skip Next.js internals and static files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
}
