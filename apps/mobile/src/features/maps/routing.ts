import {
  curvePath,
  distanceKm,
  etaMinutes,
  type LatLng,
} from "@/features/maps/geo"
import { decodePolyline } from "@/features/maps/polyline"

/**
 * Road route between two points, following real streets.
 *
 * Demo provider: the public OSRM server (OpenStreetMap roads, no API key).
 * It asks for alternatives and keeps the **shortest by distance**, so the line
 * is the shortest road path, not a straight or curved line.
 * The public server is for development only (fair-use, ~1 request/second, no
 * uptime promise). Before release, route through a Supabase Edge Function that
 * holds a paid key server-side (Google Routes API or a hosted OSRM), see
 * docs/mobile-ui.md "Maps & routing". The app never ships a routing key.
 */
export type Route = {
  path: LatLng[]
  distanceKm: number
  durationMin: number
  /** false = the router was unreachable and this is an approximate line. */
  onRoad: boolean
}

const OSRM_URL = "https://router.project-osrm.org/route/v1/driving"
const TIMEOUT_MS = 8000

const cache = new Map<string, Promise<Route>>()

const key = (a: LatLng, b: LatLng) =>
  [a.latitude, a.longitude, b.latitude, b.longitude]
    .map((n) => n.toFixed(5))
    .join(",")

type OsrmResponse = {
  code: string
  routes?: { geometry: string; distance: number; duration: number }[]
}

async function fetchOsrm(from: LatLng, to: LatLng): Promise<Route> {
  const coords = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`
  const url = `${OSRM_URL}/${coords}?overview=full&geometries=polyline&alternatives=3&steps=false`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`Routing failed (${res.status})`)
    const body = (await res.json()) as OsrmResponse
    const routes = body.routes ?? []
    if (body.code !== "Ok" || routes.length === 0) {
      throw new Error("No road route")
    }
    // Shortest road distance first (an ambulance cares about the short way).
    const best = routes.reduce((a, b) => (b.distance < a.distance ? b : a))
    const path = decodePolyline(best.geometry)
    return {
      // Start and end exactly on the pins, even when the road is a few metres off.
      path: [from, ...path, to],
      distanceKm: best.distance / 1000,
      durationMin: best.duration / 60,
      onRoad: true,
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Approximate route when offline: curved line, road distance ≈ 1.3 × straight. */
export function fallbackRoute(from: LatLng, to: LatLng): Route {
  const km = distanceKm(from, to) * 1.3
  return {
    path: curvePath(from, to),
    distanceKm: km,
    durationMin: etaMinutes(km),
    onRoad: false,
  }
}

/** Shortest road route, cached per point pair; never rejects. */
export function getRoute(from: LatLng, to: LatLng): Promise<Route> {
  const k = key(from, to)
  const hit = cache.get(k)
  if (hit) return hit
  const promise = fetchOsrm(from, to).catch(() => {
    cache.delete(k) // try the road router again next time
    return fallbackRoute(from, to)
  })
  cache.set(k, promise)
  return promise
}
