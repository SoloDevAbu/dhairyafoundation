import { z } from "zod";
const text = (max = 120) => z.string().trim().min(1).max(max);
const mobile = z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/).transform((v) =>
  "+91" + v.slice(-10)
);
const money = z.number().int().min(0).max(90_000_000_000_000);
const rupees = money.min(1000);
export const medicalAidApplicationSchema = z.strictObject({
  applicant_name: text(),
  relation: z.enum([
    "Self",
    "Parent",
    "Spouse",
    "Child",
    "Sibling",
    "Other relative",
    "Other",
  ]),
  phone: mobile,
  alt_phone: mobile.optional(),
  email: z.email().max(254).optional(),
  city: text(),
  address: text(500),
  patient_name: text(),
  patient_age: z.number().int().min(0).max(120),
  patient_gender: z.enum(["Female", "Male", "Other"]),
  diagnosis: text(2000),
  admission_status: z.enum(["admitted", "scheduled"]),
  hospital_name: text(200),
  hospital_city: text(),
  treating_doctor: text(),
  estimated_cost: rupees,
  hospital_accepts_transfer: z.literal(true),
  monthly_income: money,
  family_members: z.number().int().min(1).max(30),
  amount_requested: rupees,
  other_support: text(1000).optional(),
  information_true: z.literal(true),
  verification_consent: z.literal(true),
}).refine((v) => v.amount_requested <= v.estimated_cost, {
  path: ["amount_requested"],
});
export const aidTrackingSchema = z.strictObject({
  reference: z.string().trim().regex(/^AID-[0-9]{4}-[0-9]{4,19}$/),
  phone: mobile,
});
export const aidReplacementSchema = aidTrackingSchema.extend({
  replacement_token: z.uuid(),
});
export type MedicalAidApplicationInput = z.input<
  typeof medicalAidApplicationSchema
>;
export type AidTrackingInput = z.input<typeof aidTrackingSchema>;
export type AidReplacementInput = z.input<typeof aidReplacementSchema>;
