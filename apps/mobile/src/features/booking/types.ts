import type { LatLng } from "@/features/maps/geo"

/** Ambulance V2 shapes for the screens, mapped from the backend in `services/ambulance.ts`. */

export type AmbulanceCategory = "basic" | "medium" | "advanced"

export type Place = {
  id: string
  name: string
  /** Area / city line under the name. */
  detail: string
  coords: LatLng
  kind: "hospital" | "city" | "place"
}

export type RequestStatus =
  | "collecting"
  | "no_drivers_available"
  | "confirmed"
  | "expired"
  | "cancelled"

export type ResponseStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "withdrawn"
  | "selected"
  | "not_selected"
  | "expired"

export type BookingStatus =
  | "confirmed"
  | "driver_en_route"
  | "arrived_at_pickup"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show"

export type PaymentMethod = "cash" | "online"

/** One accepting driver: approved card fields only, never contact or position. */
export type DriverResponse = {
  responseId: string
  respondedAt: number
  expiresAt: number
  name: string
  photoUrl: string | null
  ambulancePhotoUrl: string | null
  verified: boolean
  category: AmbulanceCategory
  /** Facility names, each verified by the NGO. */
  facilities: string[]
  /** null = no reviews yet ("New"). */
  averageRating: number | null
  reviewCount: number
  /** Frozen when the driver accepted. */
  ratePaisePerKm: number
  estimatedFarePaise: number
}

/** The full card behind one response. */
export type DriverCard = DriverResponse & {
  requestId: string
  vehicleModel: string
  distanceKm: number
}

export type AmbulanceRequest = {
  id: string
  status: RequestStatus
  createdAt: number
  expiresAt: number
  pickup: Place
  destination: Place
  cityName: string
  distanceKm: number
  /** Drivers who got the request / accepted it so far. */
  recipients: number
  accepted: number
  bookingId: string | null
}

export type Slot = {
  start: number
  end: number
  /** The server's own text for `start`, sent back unchanged when booking. */
  startAt: string
}

export type Booking = {
  id: string
  code: string
  responseId: string | null
  status: BookingStatus
  scheduledStart: number
  expectedEnd: number
  revision: number
  pickup: Place
  destination: Place
  distanceKm: number
  driver: {
    name: string
    /** Only while the booking is open. */
    phone: string | null
    category: AmbulanceCategory | null
    vehicleModel: string
    vehicleNumber: string
  }
  /** The person who booked (shown to the driver). */
  patient: { name: string; phone: string | null }
  farePaise: number
  ratePaisePerKm: number
  commissionPaise: number
  paymentMethod: PaymentMethod
  /** Online payment confirmed by the server. */
  paidOnline: boolean
  cancelReason: string | null
  updatedAt: number
}

/** After-trip facts and an open fare change, read when a booking is opened. */
export type BookingExtras = {
  confirmedFarePaise: number | null
  rating: number | null
  fareChange: { id: string; proposedPaise: number; reason: string } | null
}

export type LiveLocation = {
  active: boolean
  position: LatLng | null
  heading: number
  updatedAt: number | null
  stale: boolean
}
