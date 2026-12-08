import { z } from "zod"

import {
  DONATION_CAUSES,
  DONATION_FREQUENCIES,
  DONATION_MAX_AMOUNT,
  DONATION_MIN_AMOUNT,
} from "../constants"
import { indianMobileSchema } from "./blood-request"
import { panSchema } from "./primitives"

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

export const donationSchema = z
  .object({
    frequency: z.enum(
      DONATION_FREQUENCIES,
      "Please choose one-time or monthly."
    ),
    cause: z.enum(DONATION_CAUSES, "Please choose a cause to support."),
    amount: z.coerce
      .number("Enter an amount in rupees.")
      .int("Enter a whole rupee amount.")
      .min(
        DONATION_MIN_AMOUNT,
        `The minimum donation is ${formatInr(DONATION_MIN_AMOUNT)}.`
      )
      .max(
        DONATION_MAX_AMOUNT,
        `For donations above ${formatInr(DONATION_MAX_AMOUNT)}, please contact us.`
      ),
    fullName: z
      .string()
      .trim()
      .min(2, "Please enter your full name.")
      .max(80, "Name is too long."),
    email: z.email("Enter a valid email for your receipt."),
    phone: indianMobileSchema,
    wantsTaxReceipt: z.boolean(),
    pan: z.string().trim().optional(),
    address: z.string().trim().max(300, "Address is too long.").optional(),
    isIndianCitizen: z.literal(
      true,
      "We can only accept donations from Indian citizens at present."
    ),
  })
  .superRefine(
    (value, ctx) => {
      if (value.wantsTaxReceipt !== true) return
      const pan = panSchema.safeParse(value.pan ?? "")
      if (!pan.success) {
        ctx.addIssue({
          code: "custom",
          path: ["pan"],
          message: pan.error.issues[0]?.message ?? "Enter a valid PAN.",
        })
      }
      const address = typeof value.address === "string" ? value.address : ""
      if (address.length < 10) {
        ctx.addIssue({
          code: "custom",
          path: ["address"],
          message: "Enter your full address for the 80G receipt.",
        })
      }
    },
    // Run even when other fields have errors, so every problem shows at once.
    { when: () => true }
  )

export type Donation = z.infer<typeof donationSchema>
