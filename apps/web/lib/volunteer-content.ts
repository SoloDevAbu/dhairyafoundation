// Volunteer programme content and form validation for /become-volunteer.

import {
  IconCalendarHeart,
  IconHeartHandshake,
  IconUsersGroup,
  type Icon,
} from "@tabler/icons-react"

import {
  volunteerApplicationSchema,
  type VolunteerApplicationInput,
} from "@workspace/shared/schemas"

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
    icon: IconCalendarHeart,
    title: "Start volunteering",
    body: "Once you are approved, our coordinator tells you about upcoming camps and drives.",
  },
]

/** Form state. Field names match the `volunteer_applications` columns. */
export type VolunteerFormValues = {
  full_name: string
  email: string
  phone: string
  date_of_birth: string
  city: string
  occupation: string
  interests: VolunteerInterest[]
  availability: string
  motivation: string
  consent: boolean
}

export type VolunteerField = keyof VolunteerFormValues
export type VolunteerErrors = Partial<Record<VolunteerField, string>>

/** What to tell the visitor when the backend schema refuses a field. */
function fieldMessage(field: VolunteerField, values: VolunteerFormValues) {
  switch (field) {
    case "full_name":
      return values.full_name.trim().length > 120
        ? "Name is too long."
        : "Enter your full name."
    case "email":
      return "Enter a valid email address."
    case "phone":
      return "Enter a valid 10-digit Indian mobile number."
    case "date_of_birth":
      return values.date_of_birth
        ? `Volunteers must be at least ${VOLUNTEER_MIN_AGE} years old.`
        : "Enter your date of birth."
    case "city":
      return values.city.trim().length > 120
        ? "City or area is too long."
        : "Enter your city or area."
    case "occupation":
      return "Keep it under 120 characters."
    case "interests":
      return "Choose at least one area you would like to help with."
    case "availability":
      return "Choose when you are available."
    case "motivation":
      return values.motivation.trim().length > MOTIVATION_MAX
        ? `Keep it under ${MOTIVATION_MAX} characters.`
        : `Tell us a little more (at least ${MOTIVATION_MIN} characters).`
    case "consent":
      return "Please agree so our team can contact you."
  }
}

/** Checks the form with the backend's own schema and returns what to send. */
export function parseVolunteerForm(
  values: VolunteerFormValues
):
  | { ok: true; data: VolunteerApplicationInput }
  | { ok: false; errors: VolunteerErrors } {
  const errors: VolunteerErrors = {}
  const result = volunteerApplicationSchema.safeParse({
    ...values,
    occupation: values.occupation.trim() || null,
  })
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] as VolunteerField
    errors[field] ??= fieldMessage(field, values)
  }
  // A mistyped year such as 0201 passes the backend's age check.
  if (values.date_of_birth && values.date_of_birth < "1900-01-01")
    errors.date_of_birth = "Enter a valid date."

  return result.success && Object.keys(errors).length === 0
    ? { ok: true, data: result.data }
    : { ok: false, errors }
}
