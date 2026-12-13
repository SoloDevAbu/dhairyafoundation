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
  /** Newest first. */
  donations: DonationRecord[]
}

/**
 * Sample donor shown on /profile until sign-in works.
 * TODO(auth): load the signed-in donor from Supabase instead.
 */
export const SAMPLE_DONOR: DonorAccount = {
  fullName: "Rohan Kulkarni",
  phone: "9822055443",
  email: "rohan.kulkarni@example.com",
  bloodGroup: "O-",
  gender: "Male",
  city: "Yavatmal",
  area: "Civil Lines",
  memberSince: "2025-01-12",
  photo: null,
  availableToDonate: true,
  smsAlerts: true,
  donations: [
    {
      id: "d2",
      place: "VNMC Hospital, Yavatmal",
      date: "2026-08-01",
      units: 1,
      status: "verified",
    },
    {
      id: "d1",
      place: "Azad Maidan Blood Camp",
      date: "2026-03-14",
      units: 1,
      status: "verified",
    },
  ],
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
