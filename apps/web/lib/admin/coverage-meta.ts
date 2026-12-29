/** Service coverage types and helpers shared by the server and the browser. */

import type { GeoJsonBoundary } from "@workspace/shared"

export type ServiceCityRow = {
  id: string
  code: string
  label: string
  active: boolean
  /** Drivers approved for this city. */
  approvedDrivers: number
  /** Approved drivers who have switched requests on. */
  takingRequests: number
  openRequests: number
  upcomingBookings: number
}

export type FacilityRow = {
  id: string
  code: string
  label: string
  active: boolean
  verifiedAmbulances: number
}

const EARTH_KM_PER_DEGREE = 111.32
const CIRCLE_POINTS = 48

/**
 * Closed GeoJSON polygon approximating a circle, so staff can set a city by
 * its centre and radius instead of drawing a boundary.
 */
export function circleBoundary(
  lat: number,
  lng: number,
  radiusKm: number
): GeoJsonBoundary {
  const latDelta = radiusKm / EARTH_KM_PER_DEGREE
  const lngDelta = latDelta / Math.cos((lat * Math.PI) / 180)
  const round = (n: number) => Math.round(n * 1e6) / 1e6
  const ring = Array.from(
    { length: CIRCLE_POINTS },
    (_, i): [number, number] => {
      const angle = (2 * Math.PI * i) / CIRCLE_POINTS
      return [
        round(lng + lngDelta * Math.cos(angle)),
        round(lat + latDelta * Math.sin(angle)),
      ]
    }
  )
  return { type: "Polygon", coordinates: [[...ring, ring[0]!]] }
}

/**
 * Reads pasted GeoJSON: a Polygon / MultiPolygon, or a Feature (or a
 * FeatureCollection with one feature) that contains one. Null when it is not.
 */
export function extractBoundary(text: string): unknown {
  try {
    let value = JSON.parse(text)
    if (value?.type === "FeatureCollection" && value.features?.length === 1) {
      value = value.features[0]
    }
    if (value?.type === "Feature") value = value.geometry
    if (value?.type !== "Polygon" && value?.type !== "MultiPolygon") return null
    return { type: value.type, coordinates: value.coordinates }
  } catch {
    return null
  }
}

/** "New Delhi" → "new-delhi" (city codes) or "new_delhi" (facility codes). */
export function toCode(label: string, separator: "-" | "_"): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`^${separator}+|${separator}+$`, "g"), "")
    .slice(0, 64)
}
