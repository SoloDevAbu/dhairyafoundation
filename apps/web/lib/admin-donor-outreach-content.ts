import type { BloodGroup } from "@workspace/shared/types"

import type { Tone } from "./admin-dashboard-content"

// TODO(data): replace with Supabase queries (donors view filtered by
// eligibility, and the outreach_log table).

export type MatchDonor = {
  id: string
  name: string
  bloodGroup: BloodGroup
  city: string
  area: string
  /** ISO date of the last donation. */
  lastDonated: string
  /** Past the minimum gap since the last donation and not deferred. */
  eligible: boolean
  phone: string
}

export const MATCH_DONORS: MatchDonor[] = [
  {
    id: "DNR-1042",
    name: "Arjun Nair",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Civil Lines",
    lastDonated: "2026-07-14",
    eligible: true,
    phone: "+91 98220 41234",
  },
  {
    id: "DNR-1077",
    name: "Rohan Kulkarni",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Waghapur Rd",
    lastDonated: "2026-08-02",
    eligible: true,
    phone: "+91 98501 22876",
  },
  {
    id: "DNR-1103",
    name: "Pooja Thakre",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Arni Rd",
    lastDonated: "2026-11-10",
    eligible: false,
    phone: "+91 97640 11820",
  },
  {
    id: "DNR-0988",
    name: "Vikram More",
    bloodGroup: "B-",
    city: "Yavatmal",
    area: "Lohara",
    lastDonated: "2026-05-21",
    eligible: true,
    phone: "+91 90110 55312",
  },
  {
    id: "DNR-0931",
    name: "Sneha Wagh",
    bloodGroup: "A+",
    city: "Nagpur",
    area: "Dharampeth",
    lastDonated: "2026-12-06",
    eligible: false,
    phone: "+91 98230 77401",
  },
  {
    id: "DNR-1120",
    name: "Imran Shaikh",
    bloodGroup: "A+",
    city: "Nagpur",
    area: "Sadar",
    lastDonated: "2026-06-30",
    eligible: true,
    phone: "+91 99700 31845",
  },
  {
    id: "DNR-1131",
    name: "Kiran Patil",
    bloodGroup: "B+",
    city: "Pune",
    area: "Kothrud",
    lastDonated: "2026-04-18",
    eligible: true,
    phone: "+91 98900 64127",
  },
]

export const OUTREACH_CHANNELS = [
  "Phone Call",
  "WhatsApp",
  "WhatsApp Bulk",
  "SMS",
] as const
export type OutreachChannel = (typeof OUTREACH_CHANNELS)[number]

export type OutreachOutcome =
  "agreed" | "donated" | "not_reachable" | "declined"

export const OUTREACH_OUTCOME_META: Record<
  OutreachOutcome,
  { label: string; tone: Tone }
> = {
  agreed: { label: "Agreed to donate", tone: "success" },
  donated: { label: "Donated", tone: "success" },
  not_reachable: { label: "Not reachable", tone: "warning" },
  declined: { label: "Declined", tone: "neutral" },
}

export type OutreachLogEntry = {
  id: string
  /** ISO timestamp. */
  at: string
  donor: string
  bloodGroup: BloodGroup
  requestId: string
  channel: OutreachChannel
  outcome: OutreachOutcome
  admin: string
  note: string
}

export const OUTREACH_LOG: OutreachLogEntry[] = [
  {
    id: "OUT-3381",
    at: "2026-12-06T02:41:00+05:30",
    donor: "Arjun Nair",
    bloodGroup: "O-",
    requestId: "REQ-9041",
    channel: "Phone Call",
    outcome: "agreed",
    admin: "Kavita Deshmukh",
    note: "Reaching VNMC Hospital in 20 mins",
  },
  {
    id: "OUT-3380",
    at: "2026-12-06T02:28:00+05:30",
    donor: "Vikram More",
    bloodGroup: "B-",
    requestId: "REQ-9039",
    channel: "WhatsApp Bulk",
    outcome: "not_reachable",
    admin: "Dr. Rajesh Mehta",
    note: "No reply after 10 mins",
  },
  {
    id: "OUT-3379",
    at: "2026-12-06T01:55:00+05:30",
    donor: "Sneha Wagh",
    bloodGroup: "A+",
    requestId: "REQ-9034",
    channel: "Phone Call",
    outcome: "donated",
    admin: "Kavita Deshmukh",
    note: "1 unit donated; request marked fulfilled",
  },
]

export const DONORS_CONTACTED_TODAY = 42
