import { z } from "zod"

import {
  ADMISSION_STATUSES,
  APPLICANT_RELATIONS,
  PATIENT_GENDERS,
} from "../constants"
import { indianMobileSchema } from "./blood-request"

const text = (label: string, max = 120) =>
  z
    .string()
    .trim()
    .min(2, `Please enter the ${label}.`)
    .max(max, `This is too long (${max} characters max).`)

const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, `This is too long (${max} characters max).`)
    .optional()
    .transform((value) => (value ? value : undefined))

const rupees = (label: string, min = 0) =>
  z.coerce
    .number(`Enter the ${label} in rupees.`)
    .int("Use a whole number of rupees.")
    .min(min, `Enter the ${label} in rupees.`)

/** Step 1 — person filling in the form. */
export const aidApplicantSchema = z.object({
  applicantName: text("applicant's full name", 80),
  relation: z.enum(
    APPLICANT_RELATIONS,
    "Please choose your relation to the patient."
  ),
  phone: indianMobileSchema,
  altPhone: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(indianMobileSchema.optional()),
  email: z
    .union([z.literal(""), z.email("Enter a valid email address.")])
    .optional()
    .transform((value) => (value ? value : undefined)),
  city: text("city", 80),
  address: text("residential address", 300),
})

/** Step 2 — patient. */
export const aidPatientSchema = z.object({
  patientName: text("patient's full name", 80),
  patientAge: z.coerce
    .number("Enter the patient's age.")
    .int("Enter the age in whole years.")
    .min(0, "Enter a valid age.")
    .max(120, "Enter a valid age."),
  patientGender: z.enum(PATIENT_GENDERS, "Please choose the patient's gender."),
  diagnosis: text("diagnosis or treatment needed", 300),
  admissionStatus: z.enum(
    ADMISSION_STATUSES,
    "Please choose the admission status."
  ),
})

/** Step 3 — hospital. */
export const aidHospitalSchema = z.object({
  hospitalName: text("hospital name", 160),
  hospitalCity: text("hospital city", 80),
  treatingDoctor: text("treating doctor's name", 80),
  estimatedCost: rupees("estimated treatment cost", 1000),
  hospitalAcceptsTransfer: z.literal(
    true,
    "Aid can only be paid to a hospital that accepts a direct NGO bank transfer."
  ),
})

/** Step 4 — family finances. */
export const aidFinancialSchema = z.object({
  monthlyIncome: rupees("family monthly income"),
  familyMembers: z.coerce
    .number("Enter the number of family members.")
    .int()
    .min(1, "Enter the number of family members.")
    .max(30, "Enter a valid number of family members."),
  amountRequested: rupees("amount requested", 1000),
  otherSupport: optionalText(),
})

/** Step 6 — declarations. Documents (step 5) are files and are checked in the browser. */
export const aidDeclarationSchema = z.object({
  declareTrue: z.literal(true, "Please confirm the information is true."),
  consentVerification: z.literal(
    true,
    "Please allow us to verify these details with the hospital."
  ),
})

export const medicalAidFormSchema = aidApplicantSchema
  .extend(aidPatientSchema.shape)
  .extend(aidHospitalSchema.shape)
  .extend(aidFinancialSchema.shape)
  .extend(aidDeclarationSchema.shape)
  .refine((data) => data.amountRequested <= data.estimatedCost, {
    path: ["amountRequested"],
    message: "Amount requested can't be more than the estimated cost.",
  })

export type MedicalAidFormValues = z.infer<typeof medicalAidFormSchema>

export const trackAidApplicationSchema = z.object({
  applicationId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^AID-\d{4}-\d{4,19}$/,
      "Enter your Application ID, e.g. AID-2026-0001."
    ),
  phone: indianMobileSchema,
})

/** Sending a new copy of a document the team could not accept. */
export const aidReuploadSchema = trackAidApplicationSchema.extend({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.uuid("Enter the full code our team gave you.")),
})

/** Types accepted for the application's documents (up to 5 MB each). */
export const MEDICAL_AID_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const
