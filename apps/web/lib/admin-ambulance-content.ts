// Sample data for the Ambulance V2 operations console (W05) and service
// coverage pages (W11). Shapes follow docs/api-contracts.md (V2) and
// docs/booking-state-machines.md. All people and numbers are fictional.
// TODO(data): replace with admin_list_requests, the bookings admin projection,
// service_cities and ambulance_facilities once backend Phases 12–19 exist.

import type { Tone } from "@/lib/admin-dashboard-content"

export type AmbulanceCategory = "basic" | "medium" | "advanced"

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

export type TimelineEvent = {
  at: string
  label: string
  actor: "user" | "driver" | "system" | "admin"
  detail?: string
}

export type DriverResponseRow = {
  responseId: string
  driver: string
  category: AmbulanceCategory
  ratePaisePerKm: number
  estimatePaise: number
  status: ResponseStatus
  at: string | null
}

export type AmbulanceRequestRow = {
  id: string
  shortId: string
  createdAt: string
  expiresAt: string
  city: string
  /** Coarse only in lists (no exact address). */
  pickupArea: string
  destinationArea: string
  distanceKm: number
  status: RequestStatus
  recipients: number
  delivered: number
  failedDeliveries: number
  responses: DriverResponseRow[]
  bookingId?: string
  events: TimelineEvent[]
}

export type BookingRow = {
  id: string
  code: string
  requestId: string
  city: string
  user: string
  userPhone: string
  driver: string
  driverPhone: string
  vehicle: string
  category: AmbulanceCategory
  status: BookingStatus
  scheduledStart: string
  expectedEnd: string
  revision: number
  pickupArea: string
  pickupAddress: string
  destination: string
  distanceKm: number
  ratePaisePerKm: number
  agreedFarePaise: number
  commissionBps: number
  paymentMethod: "cash" | "online"
  paymentStatus: "pending" | "paid"
  flag?: string
  cancelReason?: string
  events: TimelineEvent[]
}

export type ServiceCity = {
  id: string
  code: string
  name: string
  active: boolean
  approvedDrivers: number
  eligibleNow: number
  openRequests: number
  upcomingBookings: number
  bookings30d: number
  boundary: string
}

export type Facility = {
  code: string
  label: string
  active: boolean
  verifiedAmbulances: number
}

export const CATEGORY_LABELS: Record<AmbulanceCategory, string> = {
  basic: "Basic",
  medium: "Medium",
  advanced: "Advanced",
}

export const REQUEST_STATUS_META: Record<RequestStatus, { label: string; tone: Tone }> = {
  collecting: { label: "Collecting", tone: "primary" },
  no_drivers_available: { label: "No drivers", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "success" },
  expired: { label: "Expired", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
}

export const RESPONSE_STATUS_META: Record<ResponseStatus, { label: string; tone: Tone }> = {
  pending: { label: "No answer", tone: "neutral" },
  accepted: { label: "Accepted", tone: "primary" },
  rejected: { label: "Declined", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "warning" },
  selected: { label: "Selected", tone: "success" },
  not_selected: { label: "Not selected", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
}

export const BOOKING_STATUS_META: Record<BookingStatus, { label: string; tone: Tone }> = {
  confirmed: { label: "Confirmed", tone: "primary" },
  driver_en_route: { label: "Driver en route", tone: "success" },
  arrived_at_pickup: { label: "Arrived", tone: "success" },
  in_progress: { label: "In transport", tone: "success" },
  completed: { label: "Completed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  no_show: { label: "No-show", tone: "warning" },
}

export const REQUEST_TABS = ["collecting", "follow-up", "confirmed", "closed"] as const
export type RequestTab = (typeof REQUEST_TABS)[number]

export function requestTab(r: AmbulanceRequestRow): RequestTab {
  if (r.status === "collecting") return "collecting"
  if (r.status === "no_drivers_available" || r.failedDeliveries > 0 || r.recipients === 0)
    return "follow-up"
  if (r.status === "confirmed") return "confirmed"
  return "closed"
}

export const BOOKING_TABS = ["upcoming", "live", "flagged", "completed", "cancelled"] as const
export type BookingTab = (typeof BOOKING_TABS)[number]

export function bookingTab(b: BookingRow): BookingTab {
  if (b.flag && (b.status === "confirmed" || b.status === "driver_en_route")) return "flagged"
  if (b.status === "confirmed") return "upcoming"
  if (b.status === "driver_en_route" || b.status === "arrived_at_pickup" || b.status === "in_progress")
    return "live"
  if (b.status === "completed") return "completed"
  return "cancelled"
}

export const inrFromPaise = (paise: number) =>
  `₹${Math.round(paise / 100).toLocaleString("en-IN")}`

export const ratePerKm = (paise: number) => {
  const r = paise / 100
  return `₹${Number.isInteger(r) ? r : r.toFixed(2)}/km`
}

const resp = (
  n: number,
  driver: string,
  category: AmbulanceCategory,
  rate: number,
  km: number,
  status: ResponseStatus,
  at: string | null
): DriverResponseRow => ({
  responseId: `resp-${n}`,
  driver,
  category,
  ratePaisePerKm: rate,
  estimatePaise: Math.round(km * rate),
  status,
  at,
})

export const AMBULANCE_REQUESTS: AmbulanceRequestRow[] = [
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b001",
    shortId: "RQ-50231",
    createdAt: "2026-12-18T10:42:00+05:30",
    expiresAt: "2026-12-18T10:57:00+05:30",
    city: "Yavatmal",
    pickupArea: "Civil Lines",
    destinationArea: "Nagpur",
    distanceKm: 152.4,
    status: "collecting",
    recipients: 7,
    delivered: 7,
    failedDeliveries: 0,
    responses: [
      resp(1, "Rajesh Wankhede", "basic", 1500, 152.4, "accepted", "2026-12-18T10:42:40+05:30"),
      resp(2, "Amit Deshmukh", "medium", 2000, 152.4, "accepted", "2026-12-18T10:43:10+05:30"),
      resp(3, "Suresh Patil", "advanced", 3000, 152.4, "accepted", "2026-12-18T10:44:02+05:30"),
      resp(4, "Vikas Thakre", "basic", 1400, 152.4, "rejected", "2026-12-18T10:43:30+05:30"),
      resp(5, "Prashant Raut", "medium", 1850, 152.4, "pending", null),
      resp(6, "Nitin Bhoyar", "advanced", 3200, 152.4, "pending", null),
      resp(7, "Kiran Meshram", "basic", 1300, 152.4, "pending", null),
    ],
    events: [
      { at: "2026-12-18T10:42:00+05:30", label: "Request created", actor: "user", detail: "Pickup resolved to Yavatmal" },
      { at: "2026-12-18T10:42:01+05:30", label: "7 drivers invited", actor: "system", detail: "Push delivered to 7 devices" },
      { at: "2026-12-18T10:42:40+05:30", label: "Rajesh Wankhede accepted", actor: "driver", detail: "₹15/km · ₹2,286" },
      { at: "2026-12-18T10:43:10+05:30", label: "Amit Deshmukh accepted", actor: "driver", detail: "₹20/km · ₹3,048" },
      { at: "2026-12-18T10:43:30+05:30", label: "Vikas Thakre declined", actor: "driver" },
      { at: "2026-12-18T10:44:02+05:30", label: "Suresh Patil accepted", actor: "driver", detail: "₹30/km · ₹4,572" },
    ],
  },
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b002",
    shortId: "RQ-50229",
    createdAt: "2026-12-18T10:31:00+05:30",
    expiresAt: "2026-12-18T10:46:00+05:30",
    city: "Pune",
    pickupArea: "Kothrud",
    destinationArea: "Mumbai",
    distanceKm: 150,
    status: "collecting",
    recipients: 10,
    delivered: 9,
    failedDeliveries: 1,
    responses: [
      resp(11, "Sagar Kulkarni", "medium", 2200, 150, "accepted", "2026-12-18T10:32:10+05:30"),
      resp(12, "Imran Shaikh", "advanced", 2800, 150, "accepted", "2026-12-18T10:33:40+05:30"),
      resp(13, "Dnyanesh Pawar", "basic", 1600, 150, "pending", null),
    ],
    events: [
      { at: "2026-12-18T10:31:00+05:30", label: "Request created", actor: "user" },
      { at: "2026-12-18T10:31:01+05:30", label: "10 drivers invited", actor: "system", detail: "1 push failed: invalid token (inbox still shows it)" },
      { at: "2026-12-18T10:32:10+05:30", label: "Sagar Kulkarni accepted", actor: "driver" },
      { at: "2026-12-18T10:33:40+05:30", label: "Imran Shaikh accepted", actor: "driver" },
    ],
  },
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b003",
    shortId: "RQ-50224",
    createdAt: "2026-12-18T09:58:00+05:30",
    expiresAt: "2026-12-18T10:13:00+05:30",
    city: "Amravati",
    pickupArea: "Rajapeth",
    destinationArea: "Amravati",
    distanceKm: 6.2,
    status: "no_drivers_available",
    recipients: 3,
    delivered: 3,
    failedDeliveries: 0,
    responses: [
      resp(21, "Ganesh Ingle", "basic", 1500, 6.2, "rejected", "2026-12-18T09:59:00+05:30"),
      resp(22, "Mahesh Gawande", "basic", 1400, 6.2, "rejected", "2026-12-18T10:00:30+05:30"),
      resp(23, "Arif Khan", "medium", 1900, 6.2, "withdrawn", "2026-12-18T10:02:00+05:30"),
    ],
    events: [
      { at: "2026-12-18T09:58:00+05:30", label: "Request created", actor: "user" },
      { at: "2026-12-18T09:58:01+05:30", label: "3 drivers invited", actor: "system" },
      { at: "2026-12-18T10:02:00+05:30", label: "Closed: no drivers available", actor: "system", detail: "All recipients declined or withdrew" },
    ],
  },
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b004",
    shortId: "RQ-50218",
    createdAt: "2026-12-18T08:20:00+05:30",
    expiresAt: "2026-12-18T08:35:00+05:30",
    city: "Yavatmal",
    pickupArea: "Wadgaon",
    destinationArea: "Yavatmal",
    distanceKm: 4.6,
    status: "confirmed",
    recipients: 7,
    delivered: 7,
    failedDeliveries: 0,
    bookingId: "b-0001",
    responses: [
      resp(31, "Amit Deshmukh", "medium", 2000, 4.6, "selected", "2026-12-18T08:21:00+05:30"),
      resp(32, "Rajesh Wankhede", "basic", 1500, 4.6, "not_selected", "2026-12-18T08:21:30+05:30"),
      resp(33, "Nitin Bhoyar", "advanced", 3200, 4.6, "not_selected", "2026-12-18T08:22:10+05:30"),
      resp(34, "Vikas Thakre", "basic", 1400, 4.6, "rejected", "2026-12-18T08:20:50+05:30"),
    ],
    events: [
      { at: "2026-12-18T08:20:00+05:30", label: "Request created", actor: "user" },
      { at: "2026-12-18T08:20:01+05:30", label: "7 drivers invited", actor: "system" },
      { at: "2026-12-18T08:24:30+05:30", label: "User confirmed Amit Deshmukh", actor: "user", detail: "Booking DF-418101 · 18 Dec 11:00 AM" },
    ],
  },
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b005",
    shortId: "RQ-50207",
    createdAt: "2026-12-17T21:05:00+05:30",
    expiresAt: "2026-12-17T21:20:00+05:30",
    city: "Nagpur",
    pickupArea: "Sadar",
    destinationArea: "Nagpur",
    distanceKm: 8.9,
    status: "expired",
    recipients: 12,
    delivered: 12,
    failedDeliveries: 0,
    responses: [
      resp(41, "Rohit Meshram", "medium", 1800, 8.9, "expired", "2026-12-17T21:07:00+05:30"),
    ],
    events: [
      { at: "2026-12-17T21:05:00+05:30", label: "Request created", actor: "user" },
      { at: "2026-12-17T21:20:00+05:30", label: "Expired with 1 accepted response", actor: "system" },
    ],
  },
  {
    id: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b006",
    shortId: "RQ-50199",
    createdAt: "2026-12-17T18:40:00+05:30",
    expiresAt: "2026-12-17T18:55:00+05:30",
    city: "Yavatmal",
    pickupArea: "Lohara",
    destinationArea: "Wardha",
    distanceKm: 86.2,
    status: "cancelled",
    recipients: 7,
    delivered: 7,
    failedDeliveries: 0,
    responses: [resp(51, "Suresh Patil", "advanced", 3000, 86.2, "expired", "2026-12-17T18:42:00+05:30")],
    events: [
      { at: "2026-12-17T18:40:00+05:30", label: "Request created", actor: "user" },
      { at: "2026-12-17T18:45:00+05:30", label: "Cancelled by user", actor: "user" },
    ],
  },
]

export const AMBULANCE_BOOKINGS: BookingRow[] = [
  {
    id: "b-0001",
    code: "DF-418101",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b004",
    city: "Yavatmal",
    user: "Ramesh Bhoyar",
    userPhone: "+91 98000 00003",
    driver: "Amit Deshmukh",
    driverPhone: "+91 90000 00102",
    vehicle: "MH 29 CD 2201",
    category: "medium",
    status: "in_progress",
    scheduledStart: "2026-12-18T11:00:00+05:30",
    expectedEnd: "2026-12-18T12:00:00+05:30",
    revision: 1,
    pickupArea: "Wadgaon",
    pickupAddress: "Plot 44, Wadgaon Road, Yavatmal",
    destination: "VNMC Government Medical College",
    distanceKm: 4.6,
    ratePaisePerKm: 2000,
    agreedFarePaise: 9200,
    commissionBps: 1000,
    paymentMethod: "online",
    paymentStatus: "pending",
    events: [
      { at: "2026-12-18T08:24:30+05:30", label: "Booking confirmed", actor: "user" },
      { at: "2026-12-18T10:05:00+05:30", label: "Driver left for pickup", actor: "driver" },
      { at: "2026-12-18T10:58:00+05:30", label: "Arrived at pickup", actor: "driver" },
      { at: "2026-12-18T11:04:00+05:30", label: "Transport started", actor: "driver" },
    ],
  },
  {
    id: "b-0002",
    code: "DF-418230",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b010",
    city: "Yavatmal",
    user: "Kamal Deshpande",
    userPhone: "+91 98000 00004",
    driver: "Suresh Patil",
    driverPhone: "+91 90000 00103",
    vehicle: "MH 29 EF 3310",
    category: "advanced",
    status: "confirmed",
    scheduledStart: "2026-12-20T09:30:00+05:30",
    expectedEnd: "2026-12-20T10:30:00+05:30",
    revision: 2,
    pickupArea: "Darwha Road",
    pickupAddress: "Darwha Road, near Petrol Pump, Yavatmal",
    destination: "VNMC Government Medical College",
    distanceKm: 6.8,
    ratePaisePerKm: 3000,
    agreedFarePaise: 20400,
    commissionBps: 1000,
    paymentMethod: "cash",
    paymentStatus: "pending",
    events: [
      { at: "2026-12-17T16:10:00+05:30", label: "Booking confirmed", actor: "user", detail: "19 Dec 09:30 AM" },
      { at: "2026-12-17T19:22:00+05:30", label: "Rescheduled by user", actor: "user", detail: "Revision 2 · 20 Dec 09:30 AM" },
    ],
  },
  {
    id: "b-0003",
    code: "DF-418244",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b011",
    city: "Pune",
    user: "Sunita Joshi",
    userPhone: "+91 98000 00011",
    driver: "Imran Shaikh",
    driverPhone: "+91 90000 00211",
    vehicle: "MH 12 KL 7781",
    category: "advanced",
    status: "confirmed",
    scheduledStart: "2026-12-19T06:00:00+05:30",
    expectedEnd: "2026-12-19T10:30:00+05:30",
    revision: 1,
    pickupArea: "Kothrud",
    pickupAddress: "Lane 7, Karve Road, Kothrud, Pune",
    destination: "Tata Memorial Hospital, Mumbai",
    distanceKm: 150,
    ratePaisePerKm: 2800,
    agreedFarePaise: 420000,
    commissionBps: 1000,
    paymentMethod: "online",
    paymentStatus: "pending",
    flag: "Driver suspended after booking: contact the user for a new choice",
    events: [
      { at: "2026-12-17T14:00:00+05:30", label: "Booking confirmed", actor: "user" },
      { at: "2026-12-18T09:15:00+05:30", label: "Driver suspended", actor: "admin", detail: "Insurance expired" },
    ],
  },
  {
    id: "b-0004",
    code: "DF-417990",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b012",
    city: "Nagpur",
    user: "Vaishali Raut",
    userPhone: "+91 98000 00021",
    driver: "Rohit Meshram",
    driverPhone: "+91 90000 00301",
    vehicle: "MH 31 GH 1150",
    category: "medium",
    status: "arrived_at_pickup",
    scheduledStart: "2026-12-18T10:30:00+05:30",
    expectedEnd: "2026-12-18T11:30:00+05:30",
    revision: 1,
    pickupArea: "Sadar",
    pickupAddress: "Flat 3B, Sadar Bazar Road, Nagpur",
    destination: "GMC Hospital Nagpur",
    distanceKm: 5.1,
    ratePaisePerKm: 1800,
    agreedFarePaise: 9180,
    commissionBps: 1000,
    paymentMethod: "cash",
    paymentStatus: "pending",
    events: [
      { at: "2026-12-17T20:00:00+05:30", label: "Booking confirmed", actor: "user" },
      { at: "2026-12-18T09:50:00+05:30", label: "Driver left for pickup", actor: "driver" },
      { at: "2026-12-18T10:26:00+05:30", label: "Arrived at pickup", actor: "driver", detail: "Patient not answering phone" },
    ],
  },
  {
    id: "b-0005",
    code: "DF-417902",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b013",
    city: "Yavatmal",
    user: "Meena Kale",
    userPhone: "+91 98000 00002",
    driver: "Suresh Patil",
    driverPhone: "+91 90000 00103",
    vehicle: "MH 29 EF 3310",
    category: "advanced",
    status: "completed",
    scheduledStart: "2026-12-18T08:30:00+05:30",
    expectedEnd: "2026-12-18T09:30:00+05:30",
    revision: 1,
    pickupArea: "Arni Road",
    pickupAddress: "Arni Road, Yavatmal",
    destination: "VNMC Government Medical College",
    distanceKm: 12.4,
    ratePaisePerKm: 3000,
    agreedFarePaise: 37200,
    commissionBps: 1000,
    paymentMethod: "cash",
    paymentStatus: "paid",
    events: [
      { at: "2026-12-17T22:00:00+05:30", label: "Booking confirmed", actor: "user" },
      { at: "2026-12-18T07:45:00+05:30", label: "Driver left for pickup", actor: "driver" },
      { at: "2026-12-18T08:28:00+05:30", label: "Arrived at pickup", actor: "driver" },
      { at: "2026-12-18T08:33:00+05:30", label: "Transport started", actor: "driver" },
      { at: "2026-12-18T09:10:00+05:30", label: "Completed", actor: "driver", detail: "Cash ₹372 collected · user confirmed" },
    ],
  },
  {
    id: "b-0006",
    code: "DF-417851",
    requestId: "7d1c4e2a-0b55-4c1f-9a3e-61f0c2a1b014",
    city: "Amravati",
    user: "Prakash Tayde",
    userPhone: "+91 98000 00031",
    driver: "Arif Khan",
    driverPhone: "+91 90000 00401",
    vehicle: "MH 27 MN 4402",
    category: "medium",
    status: "cancelled",
    scheduledStart: "2026-12-18T15:00:00+05:30",
    expectedEnd: "2026-12-18T16:00:00+05:30",
    revision: 1,
    pickupArea: "Badnera",
    pickupAddress: "Station Road, Badnera",
    destination: "Irwin District Hospital",
    distanceKm: 11.2,
    ratePaisePerKm: 1900,
    agreedFarePaise: 21280,
    commissionBps: 1000,
    paymentMethod: "cash",
    paymentStatus: "pending",
    cancelReason: "Patient no longer needs transport",
    events: [
      { at: "2026-12-17T12:00:00+05:30", label: "Booking confirmed", actor: "user" },
      { at: "2026-12-18T07:30:00+05:30", label: "Cancelled by user", actor: "user", detail: "Patient no longer needs transport · time released" },
    ],
  },
]

export const SERVICE_CITIES: ServiceCity[] = [
  { id: "city-ytl", code: "YTL", name: "Yavatmal", active: true, approvedDrivers: 9, eligibleNow: 7, openRequests: 1, upcomingBookings: 6, bookings30d: 84, boundary: "District boundary · 25 km radius around city centre" },
  { id: "city-pnq", code: "PNQ", name: "Pune", active: true, approvedDrivers: 14, eligibleNow: 10, openRequests: 1, upcomingBookings: 11, bookings30d: 132, boundary: "PMC + PCMC limits" },
  { id: "city-ngp", code: "NGP", name: "Nagpur", active: true, approvedDrivers: 15, eligibleNow: 12, openRequests: 0, upcomingBookings: 8, bookings30d: 117, boundary: "NMC limits + Hingna, Kamptee" },
  { id: "city-amt", code: "AMT", name: "Amravati", active: true, approvedDrivers: 4, eligibleNow: 3, openRequests: 0, upcomingBookings: 2, bookings30d: 21, boundary: "AMC limits + Badnera" },
  { id: "city-wrd", code: "WRD", name: "Wardha", active: false, approvedDrivers: 2, eligibleNow: 0, openRequests: 0, upcomingBookings: 0, bookings30d: 0, boundary: "Draft · boundary not reviewed" },
]

export const FACILITIES: Facility[] = [
  { code: "stretcher", label: "Stretcher", active: true, verifiedAmbulances: 41 },
  { code: "oxygen", label: "Oxygen", active: true, verifiedAmbulances: 33 },
  { code: "paramedic", label: "Paramedic", active: true, verifiedAmbulances: 12 },
  { code: "monitor", label: "Cardiac monitor", active: true, verifiedAmbulances: 11 },
  { code: "defibrillator", label: "Defibrillator", active: true, verifiedAmbulances: 9 },
  { code: "ventilator", label: "Ventilator", active: true, verifiedAmbulances: 6 },
  { code: "wheelchair", label: "Wheelchair", active: true, verifiedAmbulances: 14 },
  { code: "ac", label: "Air conditioned", active: true, verifiedAmbulances: 19 },
  { code: "neonatal", label: "Neonatal incubator", active: false, verifiedAmbulances: 0 },
]

const istDateTime = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
})
const istTime = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
})

/** "18 Dec, 10:42 am" (IST). */
export const formatIstDateTime = (iso: string) => istDateTime.format(new Date(iso))
/** "10:42 am" (IST). */
export const formatIstTime = (iso: string) => istTime.format(new Date(iso))
