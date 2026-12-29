"use client"

import * as React from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"

import { ADMIN_IDLE_MS } from "@/lib/auth/admin-session"
import { createClient } from "@/lib/supabase/client"

/** Shared by every admin tab, so one busy tab keeps the others signed in. */
const STORAGE_KEY = "dhairya-admin-activity"
const WARN_MS = 2 * 60 * 1000
const CHECK_MS = 5 * 1000
/** Tell the server at most this often that the admin is still working. */
const PING_MS = 5 * 60 * 1000
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const

/**
 * Signs an admin out after `ADMIN_IDLE_MS` without a click, key press or
 * scroll, with a warning first. Needed next to the server check because pages
 * that reload themselves would otherwise keep an empty desk signed in.
 */
export function AdminIdleWatch() {
  const [warning, setWarning] = React.useState(false)

  React.useEffect(() => {
    let last = Date.now()
    let pinged = last
    let leaving = false

    const lastActivity = () =>
      Math.max(last, Number(localStorage.getItem(STORAGE_KEY)) || 0)

    const leave = async () => {
      if (leaving) return
      leaving = true
      try {
        await createClient().auth.signOut({ scope: "local" })
      } finally {
        window.location.assign("/admin/login?error=expired")
      }
    }

    const onActivity = () => {
      const now = Date.now()
      // Waking a sleeping laptop must not count as activity in time.
      if (now - lastActivity() >= ADMIN_IDLE_MS) return void leave()
      if (now - last < 1000) return
      last = now
      localStorage.setItem(STORAGE_KEY, String(now))
      setWarning(false)
      if (now - pinged < PING_MS) return
      pinged = now
      fetch("/admin/session", { cache: "no-store" })
        .then((r) => {
          if (r.redirected || r.status === 401) void leave()
        })
        // Offline: the next activity after PING_MS tries again.
        .catch(() => undefined)
    }

    const check = () => {
      const idle = Date.now() - lastActivity()
      if (idle >= ADMIN_IDLE_MS) void leave()
      else setWarning(idle >= ADMIN_IDLE_MS - WARN_MS)
    }

    localStorage.setItem(STORAGE_KEY, String(last))
    for (const e of EVENTS) {
      window.addEventListener(e, onActivity, { capture: true, passive: true })
    }
    document.addEventListener("visibilitychange", check)
    const timer = setInterval(check, CHECK_MS)
    return () => {
      for (const e of EVENTS) {
        window.removeEventListener(e, onActivity, { capture: true })
      }
      document.removeEventListener("visibilitychange", check)
      clearInterval(timer)
    }
  }, [])

  return (
    <AlertDialog open={warning}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Are you still there?</AlertDialogTitle>
          <AlertDialogDescription>
            You will be signed out in less than 2 minutes because the admin
            portal has not been used.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setWarning(false)}>
            Stay Signed In
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
