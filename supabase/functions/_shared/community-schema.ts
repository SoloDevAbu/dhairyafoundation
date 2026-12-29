// Kept in sync with packages/shared/src/schemas/community.ts by community.test.ts
import { z } from "zod";

const communityPhone = z.string().trim()
  .transform((v) =>
    v.replace(/[ ()-]/g, "").replace(/^(?:[+]?91|0)?([6-9]\d{9})$/, "+91$1")
  )
  .pipe(z.string().regex(/^[+]91[6-9]\d{9}$/));
const communityEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));

function adultInIndia(dob: string) {
  // Adding 18 calendar years clamps February 29 to February 28, like Postgres.
  const cutoff = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const anniversary =
    (Number(dob.slice(0, 4)) + 18).toString().padStart(4, "0") +
    dob.slice(4).replace("-02-29", "-02-28");
  return !dob.startsWith("0000") && Number(dob.slice(0, 4)) <= 9981 &&
    anniversary <= cutoff;
}

export const volunteerApplicationSchema = z.strictObject({
  full_name: z.string().trim().min(2).max(120),
  phone: communityPhone,
  email: communityEmail,
  date_of_birth: z.iso.date().refine(adultInIndia),
  city: z.string().trim().min(2).max(120),
  occupation: z.string().trim().max(120).nullish(),
  interests: z.array(
    z.enum([
      "blood_camps",
      "ambulance_support",
      "medical_aid",
      "awareness",
      "social_media",
      "fundraising",
      "office_support",
    ]),
  )
    .min(1).max(7).refine((v) => new Set(v).size === v.length),
  availability: z.enum(["weekdays", "weekends", "both", "events_only"]),
  motivation: z.string().trim().min(20).max(1000),
  consent: z.literal(true),
});
export const csrRequestSchema = z.strictObject({
  company_name: z.string().trim().min(1).max(160),
  contact_person: z.string().trim().min(1).max(120),
  phone: communityPhone,
  email: communityEmail,
  amount: z.number().int().positive().max(
    Math.floor(Number.MAX_SAFE_INTEGER / 100),
  ),
  message: z.string().trim().max(2000).nullish(),
});
