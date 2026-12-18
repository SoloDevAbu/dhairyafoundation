import type {
  AmbulanceCategory,
  BookingStatus,
  FacilityCode,
  Place,
  ServiceCity,
} from "@/features/booking/types"
import { distanceKm, type LatLng } from "@/features/maps/geo"

export const CATEGORY_LABELS: Record<AmbulanceCategory, string> = {
  basic: "Basic",
  medium: "Medium",
  advanced: "Advanced",
}

export const CATEGORY_HINTS: Record<AmbulanceCategory, string> = {
  basic: "Patient transport with stretcher",
  medium: "Oxygen and first aid on board",
  advanced: "ICU-style monitoring equipment",
}

/** Facility catalogue (admin-managed in V2, `ambulance_facilities`). */
export const FACILITY_LABELS: Record<FacilityCode, string> = {
  stretcher: "Stretcher",
  oxygen: "Oxygen",
  monitor: "Cardiac monitor",
  ventilator: "Ventilator",
  defibrillator: "Defibrillator",
  wheelchair: "Wheelchair",
  paramedic: "Paramedic",
  ac: "Air conditioned",
}

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  driver_en_route: "Driver on the way",
  arrived_at_pickup: "Driver arrived",
  in_progress: "On the way to drop",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
}

/** Active service cities (mock of `service_cities`). */
export const SERVICE_CITIES: ServiceCity[] = [
  {
    id: "city-ytl",
    code: "YTL",
    name: "Yavatmal",
    center: { latitude: 20.3899, longitude: 78.1307 },
    radiusKm: 25,
  },
  {
    id: "city-pune",
    code: "PNQ",
    name: "Pune",
    center: { latitude: 18.5204, longitude: 73.8567 },
    radiusKm: 30,
  },
  {
    id: "city-ngp",
    code: "NGP",
    name: "Nagpur",
    center: { latitude: 21.1458, longitude: 79.0882 },
    radiusKm: 30,
  },
  {
    id: "city-amt",
    code: "AMT",
    name: "Amravati",
    center: { latitude: 20.9374, longitude: 77.7796 },
    radiusKm: 20,
  },
]

/** Mock of `resolve_service_city(pickup)`: exactly one active city, else null. */
export function resolveServiceCity(point: LatLng): ServiceCity | null {
  const hits = SERVICE_CITIES.filter(
    (c) => distanceKm(c.center, point) <= c.radiusKm
  )
  return hits.length === 1 ? hits[0]! : null
}

/** Destinations for the "Where to?" search (mock until a places search is wired). */
export const PLACES: Place[] = [
  {
    id: "vnmc",
    name: "VNMC Government Medical College",
    detail: "Medical College Rd, Yavatmal",
    coords: { latitude: 20.3888, longitude: 78.1204 },
    kind: "hospital",
  },
  {
    id: "criticare",
    name: "Criticare Multispeciality Hospital",
    detail: "Dhamangaon Rd, Yavatmal",
    coords: { latitude: 20.3991, longitude: 78.1388 },
    kind: "hospital",
  },
  {
    id: "district",
    name: "District General Hospital",
    detail: "Civil Lines, Yavatmal",
    coords: { latitude: 20.3953, longitude: 78.1251 },
    kind: "hospital",
  },
  {
    id: "sanjivani",
    name: "Sanjivani Hospital",
    detail: "Arni Rd, Yavatmal",
    coords: { latitude: 20.3792, longitude: 78.1382 },
    kind: "hospital",
  },
  {
    id: "gmc-ngp",
    name: "GMC Hospital Nagpur",
    detail: "Medical Square, Nagpur",
    coords: { latitude: 21.1312, longitude: 79.0939 },
    kind: "hospital",
  },
  {
    id: "aiims-ngp",
    name: "AIIMS Nagpur",
    detail: "MIHAN, Nagpur",
    coords: { latitude: 21.0375, longitude: 79.0466 },
    kind: "hospital",
  },
  {
    id: "irwin-amt",
    name: "Irwin District Hospital",
    detail: "Irwin Square, Amravati",
    coords: { latitude: 20.9308, longitude: 77.7568 },
    kind: "hospital",
  },
  {
    id: "sassoon",
    name: "Sassoon General Hospital",
    detail: "Station Rd, Pune",
    coords: { latitude: 18.5268, longitude: 73.8721 },
    kind: "hospital",
  },
  {
    id: "wardha",
    name: "Sevagram Hospital (MGIMS)",
    detail: "Sevagram, Wardha",
    coords: { latitude: 20.7339, longitude: 78.6619 },
    kind: "hospital",
  },
  {
    id: "ytl-bus",
    name: "Yavatmal Bus Stand",
    detail: "Civil Lines, Yavatmal",
    coords: { latitude: 20.3925, longitude: 78.1302 },
    kind: "place",
  },
  {
    id: "darwha",
    name: "Darwha",
    detail: "Yavatmal district",
    coords: { latitude: 20.3151, longitude: 77.7733 },
    kind: "city",
  },
  {
    id: "pusad",
    name: "Pusad",
    detail: "Yavatmal district",
    coords: { latitude: 19.9128, longitude: 77.5745 },
    kind: "city",
  },
]
