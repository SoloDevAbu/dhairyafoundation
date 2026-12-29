import { z } from "zod"

export const CAMP_KINDS = ["camp", "event"] as const
export type CampKind = (typeof CAMP_KINDS)[number]

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** A blood donation camp or event, as created / edited by admins. */
export const campFormSchema = z
  .object({
    kind: z.enum(CAMP_KINDS, "Choose camp or event."),
    name: z
      .string()
      .trim()
      .min(3, "Enter a name (3+ characters).")
      .max(120, "Name is too long."),
    /** Local date, YYYY-MM-DD. */
    date: z.iso.date("Choose a date."),
    /** Local 24-hour time, HH:MM. */
    startTime: z.string().regex(TIME, "Choose a start time."),
    endTime: z.string().regex(TIME, "Choose an end time."),
    venue: z
      .string()
      .trim()
      .min(3, "Enter the venue or address.")
      .max(160, "Venue is too long."),
    city: z
      .string()
      .trim()
      .min(2, "Enter the city.")
      .max(60, "City is too long."),
    partner: z
      .string()
      .trim()
      .min(2, "Enter the partner blood bank or hospital.")
      .max(120, "Partner name is too long."),
    slotsTotal: z.coerce
      .number("Enter the number of donor slots.")
      .int("Slots must be a whole number.")
      .min(1, "At least 1 slot.")
      .max(5000, "5,000 slots at most."),
    description: z
      .string()
      .trim()
      .max(500, "Description is too long (500 characters max).")
      .optional()
      .default(""),
    featured: z.boolean().default(false),
    published: z.boolean().default(true),
  })
  .refine((c) => c.endTime > c.startTime, {
    path: ["endTime"],
    message: "End time must be after the start time.",
  })

export type CampFormInput = z.input<typeof campFormSchema>
export type CampData = z.output<typeof campFormSchema>
