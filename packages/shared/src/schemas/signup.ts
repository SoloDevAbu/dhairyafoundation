import { z } from "zod"

import { emailLoginSchema } from "./auth"
import {
  donorBloodSchema,
  donorHealthSchema,
  donorPersonalSchema,
} from "./donor-registration"

/** Step 1: who the donor is, and how they sign in. */
export const signupIdentitySchema = donorPersonalSchema
  .pick({ fullName: true, phone: true })
  .extend(emailLoginSchema.shape)

/** Step 2: blood group and where to send nearby alerts. */
export const signupBloodCitySchema = donorBloodSchema.pick({
  bloodGroup: true,
  city: true,
  area: true,
})

/** Step 3: the basic checks for voluntary whole-blood donation. */
export const signupEligibilitySchema = donorPersonalSchema
  .pick({ gender: true, dateOfBirth: true })
  .extend(
    donorBloodSchema.pick({ weightKg: true, lastDonationDate: true }).shape
  )
  .extend(donorHealthSchema.shape)

/** Step 4: permission to send blood-request SMS alerts. */
export const signupConsentSchema = z.object({
  smsAlerts: z.literal(
    true,
    "Please allow SMS alerts. They are how we reach you when blood is needed."
  ),
  whatsappUpdates: z.boolean().default(false),
  terms: z.literal(true, "Please accept the terms to create your account."),
})

export type SignupIdentity = z.infer<typeof signupIdentitySchema>
export type SignupBloodCity = z.infer<typeof signupBloodCitySchema>
export type SignupEligibility = z.infer<typeof signupEligibilitySchema>
export type SignupConsent = z.infer<typeof signupConsentSchema>

/** Fields a signed-in donor can edit on their profile. */
export const donorProfileSchema = donorPersonalSchema
  .pick({ fullName: true, email: true })
  .extend(donorBloodSchema.pick({ city: true, area: true }).shape)

export type DonorProfile = z.infer<typeof donorProfileSchema>
