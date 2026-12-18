import { z } from "zod"

import {
  DONATION_PREFERENCES,
  DONATION_TIME_SLOTS,
  DONOR_BLOOD_GROUPS,
  DONOR_GENDERS,
  DONOR_MAX_AGE,
  DONOR_MIN_AGE,
  DONOR_MIN_GAP_DAYS,
  DONOR_MIN_WEIGHT_KG,
} from "../constants"
import { indianMobileSchema } from "./blood-request"

/** Whole years between a YYYY-MM-DD date of birth and `today`. */
export function ageOn(dateOfBirth: string, today = new Date()): number {
  const [year, month, day] = dateOfBirth.split("-").map(Number)
  if (!year || !month || !day) return Number.NaN
  let age = today.getFullYear() - year
  const beforeBirthday =
    today.getMonth() + 1 < month ||
    (today.getMonth() + 1 === month && today.getDate() < day)
  if (beforeBirthday) age -= 1
  return age
}

/** Today's date as YYYY-MM-DD in local time. */
export function localIsoDate(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * First date (YYYY-MM-DD) a donor may give whole blood again after
 * `lastDonationDate`: 120 days for women, 90 days for everyone else.
 */
export function nextEligibleDonationDate(
  lastDonationDate: string,
  gender: (typeof DONOR_GENDERS)[number]
): string {
  const gap =
    gender === "Female" ? DONOR_MIN_GAP_DAYS.female : DONOR_MIN_GAP_DAYS.male
  const [year, month, day] = lastDonationDate.split("-").map(Number)
  return localIsoDate(new Date(year!, month! - 1, day! + gap))
}

const text = (message: string, max: number) =>
  z.string().trim().min(2, message).max(max, "This is too long.")

const optionalDate = z
  .union([z.literal(""), z.iso.date("Enter a valid date.")])
  .optional()
  .transform((value) => value || undefined)

export const donorPersonalSchema = z.object({
  fullName: text("Please enter your full name.", 80),
  gender: z.enum(DONOR_GENDERS, "Please choose your gender."),
  dateOfBirth: z.iso.date("Enter your date of birth.").refine((value) => {
    const age = ageOn(value)
    return age >= DONOR_MIN_AGE && age <= DONOR_MAX_AGE
  }, `Donors must be between ${DONOR_MIN_AGE} and ${DONOR_MAX_AGE} years old.`),
  phone: indianMobileSchema,
  email: z
    .union([z.literal(""), z.email("Enter a valid email address.")])
    .optional()
    .transform((value) => value || undefined),
})

export const donorBloodSchema = z.object({
  bloodGroup: z.enum(DONOR_BLOOD_GROUPS, "Please choose your blood group."),
  weightKg: z.coerce
    .number("Enter your weight in kg.")
    .min(
      DONOR_MIN_WEIGHT_KG,
      `Donors must weigh at least ${DONOR_MIN_WEIGHT_KG} kg.`
    )
    .max(250, "Enter your weight in kg."),
  city: text("Please enter your city.", 80),
  area: text("Please enter your area or locality.", 120),
  lastDonationDate: optionalDate.refine(
    (value) => !value || value <= localIsoDate(),
    "The last donation date cannot be in the future."
  ),
})

const declared = z.literal(
  true,
  "Please confirm this, or call us to check your eligibility."
)

export const donorHealthSchema = z.object({
  feelsWell: declared,
  noRecentProcedures: declared,
  noRecentMedication: declared,
  noChronicConditions: declared,
})

export const donorScheduleSchema = z.object({
  preference: z.enum(
    DONATION_PREFERENCES,
    "Please choose how you would like to donate."
  ),
  preferredDate: optionalDate.refine(
    (value) => !value || value >= localIsoDate(),
    "Choose today or a later date."
  ),
  timeSlot: z.enum(DONATION_TIME_SLOTS, "Please choose a time slot."),
  consent: z.literal(
    true,
    "Please agree to be contacted for donation coordination."
  ),
})

export const donorRegistrationSchema = donorPersonalSchema
  .extend(donorBloodSchema.shape)
  .extend(donorHealthSchema.shape)
  .extend(donorScheduleSchema.shape)

export type DonorPersonal = z.infer<typeof donorPersonalSchema>
export type DonorBlood = z.infer<typeof donorBloodSchema>
export type DonorHealth = z.infer<typeof donorHealthSchema>
export type DonorSchedule = z.infer<typeof donorScheduleSchema>
export type DonorRegistration = z.infer<typeof donorRegistrationSchema>
