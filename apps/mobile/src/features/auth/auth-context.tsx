import type { Session } from "@supabase/supabase-js"
import type { SessionContext } from "@workspace/shared/schemas"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"

import { fetchSessionContext, signOut as authSignOut } from "@/services/auth"
import { supabase } from "@/services/supabase"

export type AuthStatus = "loading" | "signed-out" | "signed-in"

type AuthContextValue = {
  status: AuthStatus
  session: Session | null
  /** `get_my_session_context()`; null until loaded or when it failed. */
  context: SessionContext | null
  /** Reloads the session context (e.g. after a rider application). */
  refresh: () => Promise<SessionContext | null>
  /** Shows saved profile changes at once, without reloading the account. */
  patchProfile: (patch: Partial<SessionContext["profile"]>) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Supabase session for the whole app. Restores the saved session on start,
 * follows sign-in / sign-out / token refresh, and loads the account context.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [context, setContext] = useState<SessionContext | null>(null)
  const [status, setStatus] = useState<AuthStatus>("loading")

  const refresh = useCallback(async () => {
    const result = await fetchSessionContext()
    const next = result.status === "ok" ? result.context : null
    setContext(next)
    return next
  }, [])

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      if (data.session) await refresh()
      if (active) setStatus(data.session ? "signed-in" : "signed-out")
    })

    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (!next) {
        setContext(null)
        setStatus("signed-out")
        return
      }
      setStatus("signed-in")
      // Load outside the callback: Supabase calls in here can deadlock.
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        setTimeout(() => void refresh(), 0)
      }
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [refresh])

  const patchProfile = useCallback(
    (patch: Partial<SessionContext["profile"]>) =>
      setContext((c) => c && { ...c, profile: { ...c.profile, ...patch } }),
    []
  )

  const signOut = useCallback(async () => {
    await authSignOut()
    setContext(null)
  }, [])

  const value = useMemo(
    () => ({ status, session, context, refresh, patchProfile, signOut }),
    [status, session, context, refresh, patchProfile, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>")
  return ctx
}
