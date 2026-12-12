import type { AmbulanceType } from "@/features/ambulance/ambulance-types"
import { type LatLng, offset } from "@/features/ambulance/geo"

export type Ambulance = {
  id: string
  type: AmbulanceType
  vehicleNumber: string
  driverName: string
  driverPhone: string
  rating: number
  /** Completed trips, shown to the user. */
  trips: number
  /** Online, approved, subscribed and not on a trip (the server-side eligibility gate). */
  available: boolean
  position: LatLng
}

// [km from user, bearing°, type, available]
const LAYOUT: [number, number, AmbulanceType, boolean][] = [
  [0.8, 40, "basic_life_support", true],
  [1.6, 160, "basic_life_support", true],
  [2.9, 290, "basic_life_support", false],
  [1.2, 250, "advanced_life_support", true],
  [3.4, 80, "advanced_life_support", true],
  [2.2, 200, "patient_transport", true],
  [4.1, 330, "patient_transport", false],
  [5.5, 120, "basic_life_support", true],
]

const DRIVERS = [
  "Rahul Patil",
  "Sandeep Jadhav",
  "Amol Deshmukh",
  "Vikas Thakre",
  "Prashant Wankhede",
  "Nitin Raut",
  "Sachin Bhoyar",
  "Kiran Meshram",
]

/** Mock fleet laid out around the user so the map always shows nearby ambulances. */
export function mockAmbulancesAround(center: LatLng): Ambulance[] {
  return LAYOUT.map(([km, bearing, type, available], i) => ({
    id: `amb-${i + 1}`,
    type,
    vehicleNumber: `MH29 AB ${String(1200 + i * 37).padStart(4, "0")}`,
    driverName: DRIVERS[i % DRIVERS.length]!,
    driverPhone: `+9190000000${String(i + 10)}`,
    trips: 120 + i * 43,
    rating: Math.round((4.5 + ((i * 7) % 5) / 10) * 10) / 10,
    available,
    position: offset(center, km, bearing),
  }))
}

/** Mock drop hospital until the booking form asks for a destination. */
export const MOCK_DESTINATION = "VNMC Government Medical College"

/** VNMC Yavatmal (approximate), the mock drop point. */
export const MOCK_DESTINATION_COORDS: LatLng = {
  latitude: 20.3888,
  longitude: 78.1204,
}
