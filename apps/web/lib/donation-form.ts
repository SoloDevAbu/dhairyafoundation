import {
  createDonationOrderSchema,
  type CreateDonationOrderInput,
} from "@workspace/shared"
import {
  DONATION_CAUSE_LABELS,
  DONATION_CAUSES,
  DONATION_MAX_AMOUNT,
  DONATION_MIN_AMOUNT,
} from "@workspace/shared/constants"

import { rupeesToPaise } from "./money"

/** Razorpay's demo key: staging uses it until real test keys are set. */
export const DEMO_RAZORPAY_KEY = "rzp_test_demo"

export type DonationField =
  | "amount"
  | "donor_name"
  | "donor_email"
  | "donor_phone"
  | "donor_pan"
  | "donor_address"
  | "citizen"
export type DonationErrors = Partial<Record<DonationField | "_root", string>>

export type DonationFormValues = {
  /** Rupees, as typed. */
  amount: string
  cause: string
  wants80g: boolean
  citizen: boolean
  donor_name: string
  donor_email: string
  donor_phone: string
  donor_pan: string
  donor_address: string
}

/** What `create-donation-order` returns. */
export type DonationOrder = {
  donation_id: string
  razorpay_order_id: string
  razorpay_key_id: string
  amount_paise: number
  currency: string
  requires_80g: boolean
}

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

/**
 * Checks the donate form and builds the `create-donation-order` payload. The
 * chosen cause has no column of its own, so it goes into `notes`.
 */
export function buildDonationOrder(
  values: DonationFormValues
):
  | { ok: true; data: CreateDonationOrderInput }
  | { ok: false; errors: DonationErrors } {
  const errors: DonationErrors = {}

  const paise = rupeesToPaise(values.amount)
  if (paise === null) {
    errors.amount = "Enter an amount in rupees."
  } else if (paise < DONATION_MIN_AMOUNT * 100) {
    errors.amount = `The minimum donation is ${rupees(DONATION_MIN_AMOUNT)}.`
  } else if (paise > DONATION_MAX_AMOUNT * 100) {
    errors.amount = `For donations above ${rupees(DONATION_MAX_AMOUNT)}, please contact us.`
  }
  if (!values.citizen) {
    errors.citizen =
      "We can only accept donations from Indian citizens at present."
  }

  const cause = DONATION_CAUSES.find((c) => c === values.cause)
  const parsed = createDonationOrderSchema.safeParse({
    // A bad amount is reported above; check the other fields all the same.
    amount_paise: errors.amount ? 100 : paise,
    requires_80g: values.wants80g,
    donor_name: values.donor_name,
    donor_email: values.donor_email.trim(),
    donor_phone: values.donor_phone.trim(),
    donor_pan: values.wants80g ? values.donor_pan : "",
    donor_address: values.wants80g ? values.donor_address : "",
    notes: cause ? `Cause: ${DONATION_CAUSE_LABELS[cause].label}` : "",
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0]) as DonationField
      errors[field] ??=
        field === "donor_phone"
          ? "Enter a valid 10-digit mobile number."
          : issue.message
    }
  }

  return parsed.success && Object.keys(errors).length === 0
    ? { ok: true, data: parsed.data }
    : { ok: false, errors }
}
