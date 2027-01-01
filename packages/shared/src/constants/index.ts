// Framework-agnostic shared constants.
export * from "./error-codes"
export * from "./domain"
export * from "./organization"

import { BLOOD_GROUPS } from "./domain"

export const URGENCY_LEVELS = [
  "critical",
  "within_24_hours",
  "planned",
] as const

export const URGENCY_LABELS: Record<(typeof URGENCY_LEVELS)[number], string> = {
  critical: "Critical",
  within_24_hours: "Within 24 hrs",
  planned: "Planned",
}

export const MAX_UNITS_PER_REQUEST = 10

export const APPLICANT_RELATIONS = [
  "Self",
  "Parent",
  "Spouse",
  "Child",
  "Sibling",
  "Other relative",
  "Other",
] as const

export const PATIENT_GENDERS = ["Female", "Male", "Other"] as const

export const ADMISSION_STATUSES = ["admitted", "scheduled"] as const

export const ADMISSION_STATUS_LABELS: Record<
  (typeof ADMISSION_STATUSES)[number],
  string
> = {
  admitted: "Currently admitted",
  scheduled: "Treatment scheduled",
}

/** Family monthly income limit (INR) for medical aid eligibility. */
export const MEDICAL_AID_INCOME_LIMIT = 25000

/** Voluntary donor eligibility limits (NBTC guidelines). */
export const DONOR_MIN_AGE = 18
export const DONOR_MAX_AGE = 65
export const DONOR_MIN_WEIGHT_KG = 45
/** Minimum days since the last whole-blood donation (men 90, women 120). */
export const DONOR_MIN_GAP_DAYS = { male: 90, female: 120 } as const

export const DONOR_GENDERS = ["Male", "Female", "Other"] as const

/** Blood group choices for a donor, including "not sure". */
export const DONOR_BLOOD_GROUPS = [...BLOOD_GROUPS, "unknown"] as const

export const DONATION_PREFERENCES = ["camp", "blood_bank", "on_call"] as const

export const DONATION_PREFERENCE_LABELS: Record<
  (typeof DONATION_PREFERENCES)[number],
  { label: string; description: string }
> = {
  camp: {
    label: "Nearest camp",
    description: "Reserve a slot at an upcoming camp in your city.",
  },
  blood_bank: {
    label: "Partner blood bank",
    description: "Walk in at a licensed partner blood bank on your day.",
  },
  on_call: {
    label: "On-call donor",
    description: "Get alerted only when a patient near you needs your group.",
  },
}

export const DONATION_TIME_SLOTS = ["morning", "afternoon", "evening"] as const

export const DONATION_TIME_SLOT_LABELS: Record<
  (typeof DONATION_TIME_SLOTS)[number],
  string
> = {
  morning: "Morning (9 AM – 12 PM)",
  afternoon: "Afternoon (12 PM – 4 PM)",
  evening: "Evening (4 PM – 7 PM)",
}

/** Health self-declarations a donor must confirm before registering. */
export const DONOR_HEALTH_DECLARATIONS = [
  {
    name: "feelsWell",
    label: "I am in good health today, with no fever, cold or infection.",
  },
  {
    name: "noRecentProcedures",
    label:
      "I have not had a tattoo, piercing or major surgery in the last 12 months.",
  },
  {
    name: "noRecentMedication",
    label:
      "I have not taken antibiotics or been vaccinated in the last 14 days.",
  },
  {
    name: "noChronicConditions",
    label:
      "I do not have HIV, hepatitis B or C, heart disease, epilepsy or insulin-dependent diabetes.",
  },
] as const

export const DONATION_FREQUENCIES = ["one_time", "monthly"] as const

export const DONATION_FREQUENCY_LABELS: Record<
  (typeof DONATION_FREQUENCIES)[number],
  string
> = {
  one_time: "One-time",
  monthly: "Monthly",
}

export const DONATION_CAUSES = [
  "blood_support",
  "medical_aid",
  "most_needed",
] as const

export const DONATION_CAUSE_LABELS: Record<
  (typeof DONATION_CAUSES)[number],
  { label: string; description: string }
> = {
  blood_support: {
    label: "Emergency Blood Support",
    description: "Camps, donor matching and blood transport.",
  },
  medical_aid: {
    label: "Medical Emergency Aid",
    description: "Surgery and ICU bills paid to hospitals.",
  },
  most_needed: {
    label: "Where Most Needed",
    description: "Let our team direct it to urgent cases.",
  },
}

/** Suggested donation amounts in INR. */
export const DONATION_PRESET_AMOUNTS = [500, 1000, 2500, 5000] as const
export const DONATION_MIN_AMOUNT = 100
export const DONATION_MAX_AMOUNT = 500000
