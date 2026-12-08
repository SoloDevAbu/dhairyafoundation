// Sample data for the admin Blood Requests queue and request detail page.
// TODO(data): load from Supabase (blood_requests, donor matches, sms_outbox).

import type { BloodGroup, UrgencyLevel } from "@workspace/shared/types"

import type { Tone } from "./admin-dashboard-content"

export const BLOOD_REQUEST_STATUSES = [
  "new",
  "searching",
  "contacted",
  "confirmed",
  "fulfilled",
  "closed",
] as const

export type BloodRequestStatus = (typeof BLOOD_REQUEST_STATUSES)[number]

export const BLOOD_REQUEST_STATUS_META: Record<
  BloodRequestStatus,
  {
    /** Table / badge wording. */
    label: string
    /** Short step name for the status flow. */
    step: string
    /** Stage-card heading on the queue page. */
    stage: string
    tone: Tone
    /** Queue-wide count (the table shows one page). */
    total: number
  }
> = {
  new: { label: "New", step: "New", stage: "New", tone: "primary", total: 7 },
  searching: {
    label: "Searching donors",
    step: "Searching",
    stage: "Searching donors",
    tone: "warning",
    total: 6,
  },
  contacted: {
    label: "Donor contacted",
    step: "Contacted",
    stage: "Donor contacted",
    tone: "primary",
    total: 4,
  },
  confirmed: {
    label: "Donor confirmed",
    step: "Confirmed",
    stage: "Donor confirmed",
    tone: "tertiary",
    total: 2,
  },
  fulfilled: {
    label: "Fulfilled",
    step: "Fulfilled",
    stage: "Fulfilled",
    tone: "success",
    total: 142,
  },
  closed: {
    label: "Closed",
    step: "Closed",
    stage: "Closed / Cancelled",
    tone: "neutral",
    total: 19,
  },
}

export type BloodRequest = {
  id: string
  patient: string
  bloodGroup: BloodGroup
  units: number
  hospital: string
  city: string
  urgency: UrgencyLevel
  status: BloodRequestStatus
  assignedAdmin: string
  /** Minutes since the request came in. TODO(data): derive from created_at. */
  ageMinutes: number
}

export const BLOOD_REQUESTS: BloodRequest[] = [
  {
    id: "REQ-9041",
    patient: "Suresh Verma",
    bloodGroup: "O-",
    units: 2,
    hospital: "VNMC Hospital",
    city: "Yavatmal",
    urgency: "critical",
    status: "searching",
    assignedAdmin: "Kavita Deshmukh",
    ageMinutes: 12,
  },
  {
    id: "REQ-9039",
    patient: "Meena Joshi",
    bloodGroup: "B-",
    units: 1,
    hospital: "Criticare Hospital",
    city: "Yavatmal",
    urgency: "within_24_hours",
    status: "contacted",
    assignedAdmin: "Dr. Rajesh Mehta",
    ageMinutes: 28,
  },
  {
    id: "REQ-9034",
    patient: "Ramesh Patil",
    bloodGroup: "A+",
    units: 3,
    hospital: "Shree Hospital",
    city: "Pune",
    urgency: "planned",
    status: "fulfilled",
    assignedAdmin: "Kavita Deshmukh",
    ageMinutes: 125,
  },
  {
    id: "REQ-9028",
    patient: "Sunita Rao",
    bloodGroup: "O+",
    units: 2,
    hospital: "St. John's Hospital",
    city: "Bengaluru",
    urgency: "planned",
    status: "closed",
    assignedAdmin: "Arjun Nair",
    ageMinutes: 1_460,
  },
]

// ---------------------------------------------------------------------------
// Request detail
// ---------------------------------------------------------------------------

export type SmsDelivery = "delivered" | "sent" | "failed"
export type SmsResponse = "can_help" | "no_reply" | "not_available"

export const SMS_DELIVERY_META: Record<
  SmsDelivery,
  { label: string; tone: Tone }
> = {
  delivered: { label: "Delivered", tone: "success" },
  sent: { label: "Sent", tone: "warning" },
  failed: { label: "Failed", tone: "primary" },
}

export const SMS_RESPONSE_META: Record<
  SmsResponse,
  { label: string; tone: Tone }
> = {
  can_help: { label: "I can help", tone: "success" },
  no_reply: { label: "No reply", tone: "neutral" },
  not_available: { label: "Not available", tone: "primary" },
}

export type SmsRecipient = {
  name: string
  bloodGroup: BloodGroup
  phone: string
  delivery: SmsDelivery
  response: SmsResponse | null
}

export type MatchedDonor = {
  id: string
  name: string
  bloodGroup: BloodGroup
  gender: "male" | "female"
  area: string
  city: string
  /** Road distance from the requesting hospital. */
  distanceKm: number
  /** ISO date of the last donation. */
  lastDonated: string
  available: boolean
  /** Outside the request city; shown only when widening the search. */
  nearby?: boolean
  phone: string
}

export type RequestNote = {
  id: string
  author?: string
  text: string
  /** ISO timestamp. */
  at: string
  tone: Tone
}

export type BloodRequestDetail = BloodRequest & {
  patientAge: number
  ward: string
  hospitalFull: string
  /** ISO date the request was raised; donation gaps are counted to it. */
  requestedOn: string
  contact: { name: string; relation: string; phone: string }
  requisition: { fileName: string; verifiedBy: string } | null
  /** Eligible + available donors an SMS blast would reach. */
  smsAudience: { base: number; compatibleExtra: number; nearbyExtra: number }
  smsTemplate: string
  smsRecipients: SmsRecipient[]
  donors: MatchedDonor[]
  notes: RequestNote[]
}

const DETAILS: Record<string, Omit<BloodRequestDetail, keyof BloodRequest>> = {
  "REQ-9041": {
    patientAge: 46,
    ward: "Trauma ICU",
    hospitalFull: "VNMC Government Medical College & Hospital, Yavatmal",
    requestedOn: "2026-12-01",
    contact: {
      name: "Ananya Verma",
      relation: "Daughter",
      phone: "+91 99001 44556",
    },
    requisition: {
      fileName: "VNMC_Requisition_9041.jpg",
      verifiedBy: "Dr. Rajesh Mehta",
    },
    smsAudience: { base: 18, compatibleExtra: 0, nearbyExtra: 11 },
    smsTemplate:
      "URGENT: O- blood needed (Critical) at VNMC Hospital, Yavatmal. Can you help? Tap https://dhairya.org/r/9041 or reply YES. -Dhairya Fdn",
    smsRecipients: [
      {
        name: "Arjun Nair",
        bloodGroup: "O-",
        phone: "+91 98220 41234",
        delivery: "delivered",
        response: "can_help",
      },
      {
        name: "Rohan Kulkarni",
        bloodGroup: "O-",
        phone: "+91 98501 22876",
        delivery: "delivered",
        response: "no_reply",
      },
      {
        name: "Vikram More",
        bloodGroup: "O-",
        phone: "+91 90110 55312",
        delivery: "sent",
        response: "not_available",
      },
      {
        name: "Suresh Patil",
        bloodGroup: "O-",
        phone: "+91 98812 90433",
        delivery: "failed",
        response: null,
      },
    ],
    donors: [
      {
        id: "DNR-1042",
        name: "Arjun Nair",
        bloodGroup: "O-",
        gender: "male",
        area: "Civil Lines",
        city: "Yavatmal",
        distanceKm: 1.8,
        lastDonated: "2026-07-14",
        available: true,
        phone: "+91 98220 41234",
      },
      {
        id: "DNR-1077",
        name: "Rohan Kulkarni",
        bloodGroup: "O-",
        gender: "male",
        area: "Waghapur Road",
        city: "Yavatmal",
        distanceKm: 3.2,
        lastDonated: "2026-08-02",
        available: true,
        phone: "+91 98501 22876",
      },
      {
        id: "DNR-1088",
        name: "Prashant Jadhao",
        bloodGroup: "O-",
        gender: "male",
        area: "Darda Nagar",
        city: "Yavatmal",
        distanceKm: 4.5,
        lastDonated: "2026-10-18",
        available: true,
        phone: "+91 97302 18845",
      },
      {
        id: "DNR-1150",
        name: "Neha Bhoyar",
        bloodGroup: "O-",
        gender: "female",
        area: "Station Road",
        city: "Wardha",
        distanceKm: 78,
        lastDonated: "2026-06-11",
        available: true,
        nearby: true,
        phone: "+91 98234 60172",
      },
    ],
    notes: [
      {
        id: "N-2",
        author: "Kavita Deshmukh",
        text: "called attendant & verified ICU requisition",
        at: "2026-12-01T02:36:00+05:30",
        tone: "primary",
      },
      {
        id: "N-1",
        text: "Request REQ-9041 received via Emergency Form",
        at: "2026-12-01T02:33:00+05:30",
        tone: "success",
      },
    ],
  },
}

/** Request + detail; requests without sample detail get sensible blanks. */
export function getBloodRequest(id: string): BloodRequestDetail | null {
  const base = BLOOD_REQUESTS.find((r) => r.id === id)
  if (!base) return null
  return {
    ...base,
    patientAge: 0,
    ward: "",
    hospitalFull: `${base.hospital}, ${base.city}`,
    requestedOn: "2026-12-01",
    contact: { name: "—", relation: "", phone: "" },
    requisition: null,
    smsAudience: { base: 0, compatibleExtra: 0, nearbyExtra: 0 },
    smsTemplate: `URGENT: ${base.bloodGroup} blood needed at ${base.hospital}, ${base.city}. Can you help? Reply YES. -Dhairya Fdn`,
    smsRecipients: [],
    donors: [],
    notes: [],
    ...DETAILS[id],
  }
}
