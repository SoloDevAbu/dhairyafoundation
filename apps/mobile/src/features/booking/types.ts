import type { LatLng } from "@/features/maps/geo"

/**
 * Ambulance V2 shapes for the mock UI. They mirror the wire values in
 * docs/booking-state-machines.md and the card fields in docs/api-contracts.md
 * ("Request and comparison"), so the screens can switch to the real RPCs
 * without changing their props.
 */

export type AmbulanceCategory = "basic" | "medium" | "advanced"

export type FacilityCode =
  | "stretcher"
  | "oxygen"
  | "monitor"
  | "ventilator"
  | "defibrillator"
  | "wheelchair"
  | "paramedic"
  | "ac"

export type Place = {
  id: string
  name: string
  /** Area / city line under the name. */
  detail: string
  coords: LatLng
  kind: "hospital" | "city" | "place"
}

export type ServiceCity = {
  id: string
  code: string
  name: string
  center: LatLng
  /** Mock boundary: circle radius in km around the centre. */
  radiusKm: number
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

/** Approved driver + primary ambulance, as a comparison card shows them. */
export type DriverProfile = {
  riderId: string
  name: string
  initials: string
  verified: boolean
  category: AmbulanceCategory
  facilities: FacilityCode[]
  vehicleNumber: string
  vehicleModel: string
  /** null = no completed reviews yet ("New"). */
  averageRating: number | null
  reviewCount: number
  ratePaisePerKm: number
  phone: string
  /** Where the driver usually starts from (mock live position source). */
  base: LatLng
  /** Weekly working hours, local IST: [weekday 0–6 (Sun = 0), "HH:MM", "HH:MM"]. */
  weeklyHours: [number, string, string][]
  /** Simulation: seconds after broadcast when the driver answers, and how. */
  answerAfterSec: number
  answer: "accept" | "reject" | "ignore"
}

export type DriverResponse = {
  responseId: string
  status: ResponseStatus
  respondedAt: number
  driver: DriverProfile
  /** Frozen at acceptance (docs/pricing-and-fare-policy.md). */
  ratePaisePerKm: number
  estimatedFarePaise: number
}

export type AmbulanceRequest = {
  id: string
  status: RequestStatus
  createdAt: number
  expiresAt: number
  pickup: Place
  destination: Place
  city: ServiceCity
  distanceKm: number
  durationMin: number
  route: LatLng[]
  recipients: number
  rejected: number
  responses: DriverResponse[]
  bookingId?: string
}

export type Slot = {
  /** Start instant (ms since epoch). */
  start: number
  /** Expected end incl. turnaround (ms). */
  end: number
}

export type BookingEvent = { at: number; label: string }

export type Booking = {
  id: string
  code: string
  requestId: string
  responseId: string
  status: BookingStatus
  scheduledStart: number
  expectedEnd: number
  revision: number
  pickup: Place
  destination: Place
  distanceKm: number
  durationMin: number
  route: LatLng[]
  driver: DriverProfile
  agreedFarePaise: number
  ratePaisePerKm: number
  paymentMethod: PaymentMethod
  paid: boolean
  rated: boolean
  cancelReason?: string
  cancelledBy?: "user" | "driver" | "admin"
  events: BookingEvent[]
  /** Road route of the current live leg: driver → pickup, then pickup → drop. */
  leg?: LatLng[]
  legKm?: number
  /** Live tracking progress along the current leg (0–1). */
  progress: number
}
