import { Redirect } from "expo-router"
import type { ReactNode } from "react"

import { useAuth } from "@/features/auth/auth-context"
import { homeRouteFor } from "@/features/auth/home-route"

/**
 * Keeps signed-out visitors out of the signed-in areas. With
 * `approvedRiderOnly`, only an approved driver gets through; anyone else is
 * sent to their own home screen. The database (RLS + RPC checks) remains the
 * real guard: this only keeps the screens consistent.
 */
export function AuthGate({
  children,
  approvedRiderOnly = false,
}: {
  children: ReactNode
  approvedRiderOnly?: boolean
}) {
  const { status, context } = useAuth()

  if (status === "loading") return null
  if (status === "signed-out") return <Redirect href="/login" />
  if (approvedRiderOnly && context?.rider?.approval_status !== "approved") {
    return <Redirect href={homeRouteFor(context)} />
  }
  return <>{children}</>
}
