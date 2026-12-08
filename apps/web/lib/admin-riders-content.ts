// Sample data for the admin Ambulance Riders (Drivers) directory.
// TODO(data): load from Supabase (riders, vehicles, rider_documents, trips,
// payouts, ratings, activity_log).

import type { Tone } from "@/lib/admin-dashboard-content"

export type RiderApproval = "approved" | "pending" | "rejected"

export const APPROVAL_META: Record<
  RiderApproval,
  { label: string; tone: Tone }
> = {
  approved: { label: "Approved", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  rejected: { label: "Rejected", tone: "primary" },
}

export type DocumentStatus = "verified" | "pending" | "expired"

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; tone: Tone }
> = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Pending", tone: "warning" },
  expired: { label: "Expired", tone: "primary" },
}

export type RiderDocument = {
  name: string
  status: DocumentStatus
  /** ISO date the document expires, when it has one. */
  expires?: string
}

export type RiderTrip = {
  id: string
  /** ISO date of the trip. */
  date: string
  from: string
  to: string
  /** Fare in INR. */
  fare: number
}

export type RiderComplaint = { id: string; summary: string; resolved: boolean }

export type RiderActivity = { at: string; text: string }

export type Rider = {
  id: string
  name: string
  phone: string
  emergencyContact: { name: string; relation: string; phone: string }
  /** Short label for the list, e.g. "ICU ALS". */
  vehicleType: string
  /** Full service class, e.g. "ICU Advanced Life Support". */
  vehicleClass: string
  registration: string
  vehicleModel: string
  vehicleEquipment: string[]
  /** ISO date the fitness certificate / permit is valid until. */
  permitValidTill: string
  city: string
  zone: string
  /** ISO month the rider joined, e.g. "2025-03". */
  joined: string
  rating: number
  ratingCount: number
  online: boolean
  approval: RiderApproval
  documents: RiderDocument[]
  payout: { method: string; account: string; lastPayout?: string }
  recentTrips: RiderTrip[]
  /** Totals in INR. */
  earnings: {
    lifetime: number
    thisMonth: number
    lastMonth: number
    pendingPayout: number
  }
  trips: number
  complaints: RiderComplaint[]
  activity: RiderActivity[]
}

export const RIDERS: Rider[] = [
  {
    id: "RID-408",
    name: "Suresh Patil",
    phone: "+91 98221 66712",
    emergencyContact: {
      name: "Anita Patil",
      relation: "Spouse",
      phone: "+91 98221 66790",
    },
    vehicleType: "ICU ALS",
    vehicleClass: "ICU Advanced Life Support",
    registration: "MH-29-AB-1042",
    vehicleModel: "Force Traveller",
    vehicleEquipment: ["Ventilator", "Defibrillator", "Oxygen (2 cylinders)"],
    permitValidTill: "2027-09-30",
    city: "Yavatmal",
    zone: "Yavatmal Zone 1",
    joined: "2025-03",
    rating: 4.9,
    ratingCount: 286,
    online: true,
    approval: "approved",
    documents: [
      {
        name: "Driving Licence (Transport)",
        status: "verified",
        expires: "2031-04-12",
      },
      { name: "Aadhaar Card", status: "verified" },
      { name: "Vehicle RC", status: "verified" },
      { name: "Insurance", status: "verified", expires: "2027-02-28" },
      { name: "Police Verification", status: "verified" },
    ],
    payout: {
      method: "Bank Transfer",
      account: "SBI ••••4821",
      lastPayout: "2026-12-01",
    },
    recentTrips: [
      {
        id: "BK-8841",
        date: "2026-12-07",
        from: "Civil Lines",
        to: "VNMC Hospital",
        fare: 1_250,
      },
      {
        id: "BK-8822",
        date: "2026-12-06",
        from: "Darda Nagar",
        to: "Criticare",
        fare: 1_100,
      },
      {
        id: "BK-8790",
        date: "2026-12-04",
        from: "Lohara",
        to: "VNMC Hospital",
        fare: 1_400,
      },
    ],
    earnings: {
      lifetime: 284_500,
      thisMonth: 9_850,
      lastMonth: 31_200,
      pendingPayout: 9_850,
    },
    trips: 318,
    complaints: [
      { id: "CMP-112", summary: "Arrived 10 minutes late", resolved: true },
    ],
    activity: [
      { at: "2026-12-08T04:12:00Z", text: "Went online" },
      { at: "2026-12-07T14:40:00Z", text: "Completed trip BK-8841" },
      { at: "2026-12-01T06:00:00Z", text: "Payout of ₹31,200 settled" },
    ],
  },
  {
    id: "RID-412",
    name: "Ramesh Shinde",
    phone: "+91 94230 99814",
    emergencyContact: {
      name: "Sunil Shinde",
      relation: "Brother",
      phone: "+91 94230 99820",
    },
    vehicleType: "Basic BLS",
    vehicleClass: "Basic Life Support",
    registration: "MH-29-CD-4410",
    vehicleModel: "Maruti Eeco",
    vehicleEquipment: ["Oxygen (1 cylinder)", "First-aid kit", "Stretcher"],
    permitValidTill: "2027-05-15",
    city: "Yavatmal",
    zone: "Yavatmal Zone 2",
    joined: "2025-11",
    rating: 4.7,
    ratingCount: 41,
    online: false,
    approval: "pending",
    documents: [
      {
        name: "Driving Licence (Transport)",
        status: "verified",
        expires: "2029-08-03",
      },
      { name: "Aadhaar Card", status: "verified" },
      { name: "Vehicle RC", status: "verified" },
      { name: "Insurance", status: "expired", expires: "2026-11-30" },
      { name: "Police Verification", status: "pending" },
    ],
    payout: { method: "UPI", account: "ramesh.s@upi" },
    recentTrips: [
      {
        id: "BK-8655",
        date: "2026-11-28",
        from: "Arni Road",
        to: "Criticare",
        fare: 750,
      },
    ],
    earnings: {
      lifetime: 38_600,
      thisMonth: 0,
      lastMonth: 6_200,
      pendingPayout: 750,
    },
    trips: 52,
    complaints: [],
    activity: [
      { at: "2026-12-02T09:30:00Z", text: "Insurance flagged as expired" },
      { at: "2026-11-28T11:05:00Z", text: "Completed trip BK-8655" },
    ],
  },
]

export const getRider = (id: string) => RIDERS.find((r) => r.id === id)

/** One-line account status for a rider's header. */
export function riderStatus(r: Rider): { label: string; tone: Tone } {
  if (r.approval === "approved")
    return r.online
      ? { label: "Verified & Online", tone: "success" }
      : { label: "Verified & Offline", tone: "neutral" }
  if (r.approval === "pending")
    return { label: "Pending Approval", tone: "warning" }
  return { label: "Rejected", tone: "primary" }
}

const monthFmt = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** "2025-03" → "Mar 2025" */
export const formatJoined = (isoMonth: string) =>
  monthFmt.format(new Date(`${isoMonth}-01T00:00:00Z`))
