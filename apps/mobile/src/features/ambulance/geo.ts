export type LatLng = { latitude: number; longitude: number }

/** City centre used when the user has not shared their location. */
export const YAVATMAL_CENTER: LatLng = { latitude: 20.3899, longitude: 78.1307 }

/** Mock matching radius for auto-dispatch (km). */
export const MATCH_RADIUS_KM = 10

/** Average city ambulance speed used for ETA (km/h). */
const CITY_SPEED_KMH = 30

const toRad = (d: number) => (d * Math.PI) / 180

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
