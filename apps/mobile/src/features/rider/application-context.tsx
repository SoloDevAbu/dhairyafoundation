import { createContext, type ReactNode, useContext, useMemo } from "react"

import { useAuth } from "@/features/auth/auth-context"
import { useLoad } from "@/lib/use-load"
import type { ApiFailure } from "@/services/api"
import {
  type DriverApplication,
  loadApplication,
} from "@/services/driver-application"

type Value = {
  userId: string | null
  data: DriverApplication | null
  loading: boolean
  error: ApiFailure | null
  reload: () => Promise<void>
}

const Ctx = createContext<Value | null>(null)

/** The signed-in person's driver application, always read from the server. */
export function ApplicationProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  // Refreshed now and then, so the NGO's decision shows up by itself.
  const { data, loading, error, reload } = useLoad(
    userId,
    () => loadApplication(userId!),
    60_000
  )
  const value = useMemo(
    () => ({ userId, data, loading, error, reload }),
    [userId, data, loading, error, reload]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApplication() {
  const ctx = useContext(Ctx)
  if (!ctx)
    throw new Error("useApplication must be used inside <ApplicationProvider>")
  return ctx
}
