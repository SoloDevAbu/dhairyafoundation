"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { IconPlugConnectedX } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { createClient } from "@/lib/supabase/client"

/** Wait this long after an event, so a burst causes one reload. */
const BURST_MS = 500

type LiveTable = "ambulance_requests" | "driver_responses" | "bookings"

/**
 * Keeps a page's server data fresh: reloads when one of `tables` changes, and
 * every few seconds as a fallback. Change events are used only as a signal;
 * the data always comes from the server.
 */
export function AutoRefresh({
  seconds = 20,
  tables,
}: {
  seconds?: number
  tables?: LiveTable[]
}) {
  const router = useRouter()
  const [paused, setPaused] = React.useState(false)
  const watched = tables?.join(",") ?? ""

  React.useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh()
    }, seconds * 1000)
    return () => clearInterval(timer)
  }, [router, seconds])

  React.useEffect(() => {
    if (!watched) return
    const supabase = createClient()
    let burst: ReturnType<typeof setTimeout> | undefined
    let dropped = false
    const reload = () => {
      clearTimeout(burst)
      burst = setTimeout(() => router.refresh(), BURST_MS)
    }

    const channel = supabase.channel(`admin-live-${crypto.randomUUID()}`)
    for (const table of watched.split(",")) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        reload
      )
    }
    let closed = false
    channel.subscribe((status) => {
      if (closed) return
      const live = status === "SUBSCRIBED"
      setPaused(!live)
      // Events sent while we were away are lost: load everything again.
      if (live && dropped) reload()
      dropped = !live
    })

    return () => {
      closed = true
      clearTimeout(burst)
      void supabase.removeChannel(channel)
    }
  }, [router, watched])

  if (!paused) return null
  return (
    <Alert role="status">
      <IconPlugConnectedX aria-hidden />
      <AlertDescription>
        Live updates are paused. This page still reloads every {seconds}{" "}
        seconds.
      </AlertDescription>
    </Alert>
  )
}
