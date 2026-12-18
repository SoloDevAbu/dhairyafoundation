import { useEffect, useState } from "react"

import type { LatLng } from "@/features/maps/geo"
import { getRoute, type Route } from "@/features/maps/routing"

/** Shortest road route between two points; `null` while loading or without points. */
export function useRoute(from: LatLng | null | undefined, to: LatLng | null | undefined) {
  const [route, setRoute] = useState<Route | null>(null)
  const [loading, setLoading] = useState(false)

  const fromKey = from ? `${from.latitude},${from.longitude}` : ""
  const toKey = to ? `${to.latitude},${to.longitude}` : ""

  useEffect(() => {
    if (!from || !to) {
      setRoute(null)
      return
    }
    let alive = true
    setLoading(true)
    getRoute(from, to).then((r) => {
      if (!alive) return
      setRoute(r)
      setLoading(false)
    })
    return () => {
      alive = false
    }
    // Points are compared by value.
  }, [fromKey, toKey])

  return { route, loading }
}
