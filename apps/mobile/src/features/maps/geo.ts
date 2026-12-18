export type LatLng = { latitude: number; longitude: number }

/** City centre used when the user has not shared their location. */
export const YAVATMAL_CENTER: LatLng = { latitude: 20.3899, longitude: 78.1307 }

/** Average city ambulance speed used for mock ETAs (km/h). */
const CITY_SPEED_KMH = 30

const toRad = (d: number) => (d * Math.PI) / 180
const toDeg = (r: number) => (r * 180) / Math.PI

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371
  const dLat = toRad(b.latitude - a.latitude)
  const dLng = toRad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function etaMinutes(km: number): number {
  return Math.max(1, Math.round((km / CITY_SPEED_KMH) * 60))
}

/** Compass bearing (0 = north, clockwise) from `a` to `b`, in degrees. */
export function bearing(a: LatLng, b: LatLng): number {
  const φ1 = toRad(a.latitude)
  const φ2 = toRad(b.latitude)
  const Δλ = toRad(b.longitude - a.longitude)
  const y = Math.sin(Δλ) * Math.cos(φ2)
  const x =
    Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

/** Point `km` away from `from` towards `bearingDeg`. */
export function offset(from: LatLng, km: number, bearingDeg: number): LatLng {
  const b = toRad(bearingDeg)
  return {
    latitude: from.latitude + (km / 111) * Math.cos(b),
    longitude:
      from.longitude +
      (km / (111 * Math.cos(toRad(from.latitude)))) * Math.sin(b),
  }
}

/** Move `from` a fraction `t` (0–1) of the way to `to`. */
export function lerp(from: LatLng, to: LatLng, t: number): LatLng {
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * t,
    longitude: from.longitude + (to.longitude - from.longitude) * t,
  }
}

export const formatKm = (km: number) =>
  km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`

/** "1 hr 25 min" / "18 min". */
export function formatDuration(minutes: number) {
  const m = Math.max(1, Math.round(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} hr ${rest} min` : `${h} hr`
}

/**
 * Gently curved path from `a` to `b` (quadratic curve, `n` segments).
 * Only a fallback when the road router cannot be reached.
 */
export function curvePath(a: LatLng, b: LatLng, n = 40): LatLng[] {
  const mid = lerp(a, b, 0.5)
  const bend = 0.12
  const control = {
    latitude: mid.latitude - (b.longitude - a.longitude) * bend,
    longitude: mid.longitude + (b.latitude - a.latitude) * bend,
  }
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const u = 1 - t
    return {
      latitude:
        u * u * a.latitude + 2 * u * t * control.latitude + t * t * b.latitude,
      longitude:
        u * u * a.longitude +
        2 * u * t * control.longitude +
        t * t * b.longitude,
    }
  })
}

/** Length of a path in km. */
export const pathKm = (path: LatLng[]) =>
  path.reduce((km, p, i) => (i ? km + distanceKm(path[i - 1]!, p) : km), 0)

/**
 * Where a vehicle is after travelling fraction `t` (0–1) of `path`:
 * position, heading, the part already driven and the part still ahead.
 */
export function pointAlong(path: LatLng[], t: number) {
  if (path.length === 0) {
    return { position: YAVATMAL_CENTER, heading: 0, done: [], ahead: [] }
  }
  if (path.length === 1 || t <= 0) {
    const heading = path.length > 1 ? bearing(path[0]!, path[1]!) : 0
    return { position: path[0]!, heading, done: [path[0]!], ahead: path }
  }
  const total = pathKm(path)
  let target = Math.min(1, t) * total
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const seg = distanceKm(a, b)
    if (target <= seg || i === path.length - 1) {
      const f = seg === 0 ? 1 : Math.min(1, target / seg)
      const position = lerp(a, b, f)
      return {
        position,
        heading: bearing(a, b),
        done: [...path.slice(0, i), position],
        ahead: [position, ...path.slice(i)],
      }
    }
    target -= seg
  }
  const last = path[path.length - 1]!
  return { position: last, heading: 0, done: path, ahead: [last] }
}
