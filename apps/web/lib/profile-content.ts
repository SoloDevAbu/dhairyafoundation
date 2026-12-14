import type {
  DONOR_BLOOD_GROUPS,
  DONOR_GENDERS,
} from "@workspace/shared/constants"

export type DonationRecord = {
  id: string
  place: string
  /** YYYY-MM-DD */
  date: string
  units: number
  status: "verified" | "pending"
}

export type DonorAccount = {
  fullName: string
  /** 10-digit Indian mobile, without +91. */
  phone: string
  email: string
  bloodGroup: (typeof DONOR_BLOOD_GROUPS)[number]
  gender: (typeof DONOR_GENDERS)[number]
  city: string
  area: string
  /** YYYY-MM-DD */
  memberSince: string
  photo: string | null
  availableToDonate: boolean
  smsAlerts: boolean
  /** Own `blood_donors` row, or null when not registered as a donor. */
  donorRecord: {
    isVerified: boolean
    /** YYYY-MM-DD */
    lastDonatedOn: string | null
  } | null
  /** Newest first. */
  donations: DonationRecord[]
}

/** The parts of `profiles` the account pages show. */
export type ProfileSummary = {
  full_name: string
  email: string | null
  /** E.164, e.g. `+919822055443`. */
  phone: string | null
  blood_alert_opt_in: boolean
  created_at: string
}

/** 10-digit Indian mobile from E.164, or "" when there is none. */
export const nationalPhone = (phone: string | null) =>
  phone?.startsWith("+91") ? phone.slice(3) : ""

/** The parts of the user's own `blood_donors` row the profile shows. */
export type DonorRecordSummary = {
  blood_group: Exclude<DonorAccount["bloodGroup"], "unknown">
  city_area: string
  is_available: boolean
  is_verified: boolean
  last_donated_on: string | null
}

/**
 * The signed-in user as a `DonorAccount`. Blood group, area and availability
 * come from their `blood_donors` row (W07) when they registered as a donor;
 * donation history stays empty until W04.
 */
export function accountFromProfile(
  profile: ProfileSummary,
  photo: string | null,
  donor: DonorRecordSummary | null = null
): DonorAccount {
  return {
    fullName: profile.full_name,
    phone: nationalPhone(profile.phone),
    email: profile.email ?? "",
    bloodGroup: donor?.blood_group ?? "unknown",
    gender: "Other",
    city: "",
    area: donor?.city_area ?? "",
    memberSince: profile.created_at.slice(0, 10),
    photo,
    availableToDonate: donor?.is_available ?? false,
    smsAlerts: profile.blood_alert_opt_in,
    donations: [],
    donorRecord: donor
      ? { isVerified: donor.is_verified, lastDonatedOn: donor.last_donated_on }
      : null,
  }
}

export const formatPhone = (phone: string) =>
  `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })

export const bloodGroupLabel = (group: string) =>
  group === "unknown" ? "Not sure" : group.replace("-", "−")

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")

/** Values the Personal Details card starts with; keys match its field names. */
export const donorDetailValues = (donor: DonorAccount) => ({
  fullName: donor.fullName,
  phone: donor.phone,
  email: donor.email,
  city: donor.city,
  area: donor.area,
  bloodGroup: donor.bloodGroup,
  photo: donor.photo ?? "",
})
