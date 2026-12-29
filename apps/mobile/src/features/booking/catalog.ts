import type {
  AmbulanceCategory,
  BookingStatus,
  Place,
} from "@/features/booking/types"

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

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  driver_en_route: "Driver on the way",
  arrived_at_pickup: "Driver arrived",
  in_progress: "On the way to drop",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
}

/** Common hospitals and towns, offered before the user types an address. */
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
