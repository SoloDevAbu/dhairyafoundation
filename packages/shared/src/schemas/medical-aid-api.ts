import { z } from "zod"

/**
 * Payload for `POST /functions/v1/public-aid-application` (field `payload`
 * of the multipart body). Amounts are whole rupees; the Edge Function stores
 * paise. Keep in sync with `supabase/functions/_shared/validation.ts`.
 */
const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/

const indianMobile = z
  .string()
  .trim()
  .transform((v) =>
    v.replace(/[\s\-()]/g, "").replace(/^(\+91|91|0)(?=[6-9]\d{9}$)/, "")
  )
  .transform((v) => (/^[6-9]\d{9}$/.test(v) ? `+91${v}` : v))
  .pipe(
    z
      .string()
      .regex(INDIAN_MOBILE, "Enter a valid 10-digit Indian mobile number.")
  )

const text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`)

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))

const rupees = (min: number, max: number, label: string) =>
  z
    .number(`${label} must be a number.`)
    .int(`${label} must be a whole number of rupees.`)
    .min(min, `${label} must be at least ₹${min}.`)
    .max(max, `${label} is too large.`)

export const MEDICAL_AID_RELATIONS = [
  "Self",
  "Parent",
  "Spouse",
  "Child",
  "Sibling",
  "Other relative",
  "Other",
] as const

export const publicMedicalAidApplicationSchema = z
  .object({
    applicant_name: text(2, 80, "Applicant name"),
    relation: z.enum(MEDICAL_AID_RELATIONS),
    phone: indianMobile,
    alt_phone: z
      .union([z.literal(""), z.null(), indianMobile])
      .optional()
      .transform((v) => (v ? v : null)),
    email: z
      .union([
        z.literal(""),
        z.null(),
        z
          .string()
          .trim()
          .toLowerCase()
          .email("Enter a valid email address.")
          .max(254),
      ])
      .optional()
      .transform((v) => (v ? v : null)),
    city: text(2, 80, "City"),
    address: text(2, 300, "Address"),
    patient_name: text(2, 80, "Patient name"),
    patient_age: z.number().int().min(0).max(120),
    patient_gender: z.enum(["Female", "Male", "Other"]),
    diagnosis: text(2, 300, "Diagnosis"),
    admission_status: z.enum(["admitted", "scheduled"]),
    hospital_name: text(2, 160, "Hospital name"),
    hospital_city: text(2, 80, "Hospital city"),
    treating_doctor: text(2, 80, "Treating doctor"),
    estimated_cost: rupees(1000, 100_000_000, "Estimated cost"),
    monthly_income: rupees(0, 100_000_000, "Monthly income"),
    family_members: z.number().int().min(1).max(30),
    amount_requested: rupees(1000, 100_000_000, "Amount requested"),
    other_support: optionalText(500, "Other support"),
  })
  .strict()
  .refine((d) => d.amount_requested <= d.estimated_cost, {
    path: ["amount_requested"],
    message: "Amount requested can't be more than the estimated cost.",
  })

export type PublicMedicalAidApplicationInput = z.infer<
  typeof publicMedicalAidApplicationSchema
>

/** Multipart file fields and their limits. */
export const MEDICAL_AID_FILE_FIELDS = {
  cost_estimate: { kind: "cost_estimate", min: 1, max: 1 },
  medical_reports: { kind: "medical_report", min: 1, max: 5 },
  id_income_proof: { kind: "id_income_proof", min: 1, max: 5 },
} as const

export const MEDICAL_AID_MAX_FILE_BYTES = 5 * 1024 * 1024
export const MEDICAL_AID_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export interface PublicMedicalAidApplicationResponse {
  application_id: string
  reference: string
  status: string
}
