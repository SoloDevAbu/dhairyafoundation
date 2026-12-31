import { z } from "zod"

import {
  BLOOD_GROUPS,
  MAX_UNITS_PER_REQUEST,
  URGENCY_LEVELS,
} from "../constants"

/** Indian mobile number: 10 digits starting 6–9, optional +91 / 0 prefix and spaces. */
export const indianMobileSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
  .pipe(
    z
      .string()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number.")
  )

const requiredText = (label: string, max = 120) =>
  z
    .string()
    .trim()
    .min(2, `Please enter the ${label}.`)
    .max(max, `${label[0]!.toUpperCase()}${label.slice(1)} is too long.`)

export const bloodRequestSchema = z.object({
  patientName: requiredText("patient name", 80),
  bloodGroup: z.enum(BLOOD_GROUPS, "Please choose the blood group needed."),
  units: z.coerce
    .number("Enter the number of units.")
    .int("Units must be a whole number.")
    .min(1, "At least 1 unit is required.")
    .max(
      MAX_UNITS_PER_REQUEST,
      `For more than ${MAX_UNITS_PER_REQUEST} units, call the helpline.`
    ),
  hospital: requiredText("hospital name", 160),
  city: requiredText("city", 80),
  area: requiredText("area or locality", 120),
  contactPerson: requiredText("contact person's name", 80),
  phone: indianMobileSchema,
  urgency: z.enum(URGENCY_LEVELS, "Please choose the urgency level."),
  consent: z.literal(
    true,
    "Please confirm this is a genuine medical requirement."
  ),
})

export type BloodRequest = z.infer<typeof bloodRequestSchema>

export const trackRequestSchema = z.object({
  requestId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^REQ-\d{3,}$/, "Enter your Request ID, e.g. REQ-9045."),
  phone: indianMobileSchema,
})

export type TrackRequest = z.infer<typeof trackRequestSchema>
