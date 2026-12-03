// Framework-agnostic shared constants.

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const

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
  "Guardian",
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
