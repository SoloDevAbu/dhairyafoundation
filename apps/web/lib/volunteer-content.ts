// Volunteer programme content and form validation for /become-volunteer.
// TODO(data): no backend yet. Move the validation into a shared Zod schema
// (`@workspace/shared/schemas`) and submit through an Edge Function once the
// volunteer_applications table exists.

import {
  IconCertificate,
  IconHeartHandshake,
  IconUsersGroup,
  type Icon,
} from "@tabler/icons-react"

export const VOLUNTEER_INTERESTS = [
  { value: "blood_camps", label: "Blood donation camps" },
  { value: "ambulance_support", label: "Ambulance & emergency support" },
  { value: "medical_aid", label: "Medical aid & patient help" },
  { value: "awareness", label: "Awareness drives & events" },
  { value: "social_media", label: "Social media & design" },
  { value: "fundraising", label: "Fundraising" },
  { value: "office_support", label: "Office & data support" },
] as const

export type VolunteerInterest = (typeof VOLUNTEER_INTERESTS)[number]["value"]

export const VOLUNTEER_AVAILABILITY = [
  { value: "weekdays", label: "Weekdays" },
  { value: "weekends", label: "Weekends" },
  { value: "both", label: "Weekdays & weekends" },
  { value: "events_only", label: "Only for events / camps" },
] as const

export type VolunteerAvailability =
  (typeof VOLUNTEER_AVAILABILITY)[number]["value"]

export const VOLUNTEER_INTEREST_LABELS = Object.fromEntries(
  VOLUNTEER_INTERESTS.map((i) => [i.value, i.label])
) as Record<VolunteerInterest, string>

export const VOLUNTEER_AVAILABILITY_LABELS = Object.fromEntries(
  VOLUNTEER_AVAILABILITY.map((a) => [a.value, a.label])
) as Record<VolunteerAvailability, string>

export const VOLUNTEER_MIN_AGE = 18
export const MOTIVATION_MIN = 20
export const MOTIVATION_MAX = 1000

export const VOLUNTEER_STEPS: { icon: Icon; title: string; body: string }[] = [
  {
    icon: IconUsersGroup,
    title: "Apply online",
    body: "Fill in this short form with your details and the kind of work you would like to do.",
  },
  {
    icon: IconHeartHandshake,
    title: "Our team reviews it",
    body: "A coordinator checks your application and may call you before approving it.",
  },
  {
    icon: IconCertificate,
    title: "Get your certificate",
    body: "Once approved, your volunteer certificate is sent to your email address.",
  },
]

export type VolunteerFormValues = {
  fullName: string
  email: string
  phone: string
  dateOfBirth: string
  city: string
  occupation: string
  interests: VolunteerInterest[]
  availability: string
  motivation: string
  consent: boolean
}

export type VolunteerField = keyof VolunteerFormValues
export type VolunteerErrors = Partial<Record<VolunteerField, string>>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Keeps the last 10 digits of an Indian mobile number (drops +91 / 0). */
export function normalizeIndianMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  return digits.length > 10 ? digits.slice(-10) : digits
}

function ageOn(dateOfBirth: string, today: Date): number {
  const dob = new Date(`${dateOfBirth}T00:00:00`)
  let age = today.getFullYear() - dob.getFullYear()
  const beforeBirthday =
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())
  if (beforeBirthday) age -= 1
  return age
}

/** Validates the volunteer form. Returns an empty object when valid. */
export function validateVolunteerForm(
  values: VolunteerFormValues,
  today = new Date()
): VolunteerErrors {
  const errors: VolunteerErrors = {}
  const name = values.fullName.trim()
  if (name.length < 2) errors.fullName = "Enter your full name."
  else if (name.length > 120) errors.fullName = "Name is too long."

  if (!EMAIL_RE.test(values.email.trim()))
    errors.email = "Enter a valid email address. Your certificate is sent here."

  if (!/^[6-9]\d{9}$/.test(normalizeIndianMobile(values.phone)))
    errors.phone = "Enter a valid 10-digit Indian mobile number."

  if (!values.dateOfBirth) errors.dateOfBirth = "Enter your date of birth."
  else if (Number.isNaN(Date.parse(values.dateOfBirth)))
    errors.dateOfBirth = "Enter a valid date."
  else if (ageOn(values.dateOfBirth, today) < VOLUNTEER_MIN_AGE)
    errors.dateOfBirth = `Volunteers must be at least ${VOLUNTEER_MIN_AGE} years old.`

  if (values.city.trim().length < 2) errors.city = "Enter your city or area."

  if (values.interests.length === 0)
    errors.interests = "Choose at least one area you would like to help with."

  if (!VOLUNTEER_AVAILABILITY.some((a) => a.value === values.availability))
    errors.availability = "Choose when you are available."

  const motivation = values.motivation.trim()
  if (motivation.length < MOTIVATION_MIN)
    errors.motivation = `Tell us a little more (at least ${MOTIVATION_MIN} characters).`
  else if (motivation.length > MOTIVATION_MAX)
    errors.motivation = `Keep it under ${MOTIVATION_MAX} characters.`

  if (!values.consent)
    errors.consent = "Please agree so our team can contact you."

  return errors
}
