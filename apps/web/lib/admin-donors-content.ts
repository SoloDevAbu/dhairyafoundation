// Sample data for the admin Verified Donors directory.
// TODO(data): load from Supabase (verified donors view) with server-side
// filtering and pagination.

import { DONOR_MIN_GAP_DAYS } from "@workspace/shared/constants"
import type { BloodGroup } from "@workspace/shared/types"

import type { Tone } from "@/lib/admin-dashboard-content"

/** Total verified donors across the network (all pages). */
export const TOTAL_VERIFIED_DONORS = 48_320

export const DONOR_AVAILABILITIES = ["available", "unavailable"] as const
export type DonorAvailability = (typeof DONOR_AVAILABILITIES)[number]

export const AVAILABILITY_META: Record<
  DonorAvailability,
  { label: string; tone: Tone }
> = {
  available: { label: "Available", tone: "success" },
  unavailable: { label: "Unavailable", tone: "primary" },
}

export const ELIGIBILITY_META = {
  eligible: { label: "Eligible", tone: "success" },
  waiting: { label: "Not yet eligible", tone: "warning" },
} as const satisfies Record<string, { label: string; tone: Tone }>

export type DonorEligibility = keyof typeof ELIGIBILITY_META

export type VerifiedDonor = {
  id: string
  name: string
  phone: string
  gender: "Male" | "Female"
  bloodGroup: BloodGroup
  city: string
  area: string
  /** ISO date of the last donation. */
  lastDonated: string
  totalDonations: number
  timesContacted: number
  /** Donor's own opt-in to be contacted right now. */
  availability: DonorAvailability
}

const DAY_MS = 86_400_000

/** ISO date when the donor may donate again (gap depends on gender). */
export function nextEligibleDate(donor: VerifiedDonor) {
  const gap =
    donor.gender === "Female"
      ? DONOR_MIN_GAP_DAYS.female
      : DONOR_MIN_GAP_DAYS.male
  const last = Date.parse(`${donor.lastDonated}T00:00:00Z`)
  return new Date(last + gap * DAY_MS).toISOString().slice(0, 10)
}

/** Eligibility as of `today` (ISO date). */
export function donorEligibility(
  donor: VerifiedDonor,
  today: string
): DonorEligibility {
  return nextEligibleDate(donor) <= today ? "eligible" : "waiting"
}

export const VERIFIED_DONORS: VerifiedDonor[] = [
  {
    id: "DNR-1042",
    name: "Arjun Nair",
    phone: "+91 98230 11224",
    gender: "Male",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Civil Lines",
    lastDonated: "2026-07-14",
    totalDonations: 14,
    timesContacted: 5,
    availability: "available",
  },
  {
    id: "DNR-1077",
    name: "Rohan Kulkarni",
    phone: "+91 98450 11223",
    gender: "Male",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Waghapur Rd",
    lastDonated: "2026-08-02",
    totalDonations: 6,
    timesContacted: 2,
    availability: "available",
  },
  {
    id: "DNR-1110",
    name: "Prashant Jadhao",
    phone: "+91 97650 88210",
    gender: "Male",
    bloodGroup: "O-",
    city: "Yavatmal",
    area: "Darda Nagar",
    lastDonated: "2026-10-18",
    totalDonations: 3,
    timesContacted: 1,
    availability: "unavailable",
  },
  {
    id: "DNR-0931",
    name: "Sneha Wagh",
    phone: "+91 94221 77412",
    gender: "Female",
    bloodGroup: "A+",
    city: "Pune",
    area: "Kothrud",
    lastDonated: "2026-06-20",
    totalDonations: 9,
    timesContacted: 4,
    availability: "available",
  },
]
