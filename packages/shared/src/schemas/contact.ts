import { z } from "zod"

export const CONTACT_SUBJECTS = [
  "Organize a Blood Donation Camp",
  "Request Blood",
  "Donor Eligibility Question",
  "Hospital / Blood Bank Partnership",
  "Medical Aid Support",
  "Other",
] as const

export const contactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your name.")
    .max(80, "Name is too long."),
  email: z.email("Please enter a valid email address."),
  subject: z.enum(CONTACT_SUBJECTS, "Please choose a subject."),
  message: z
    .string()
    .trim()
    .min(10, "Please write at least 10 characters.")
    .max(2000, "Message is too long (2,000 characters max)."),
})

export type ContactMessage = z.infer<typeof contactMessageSchema>
