/**
 * Mock ride-payment gateway (UI phase, no backend).
 *
 * Shape follows the real Phase 5 flow (docs/architecture.md §5.5):
 *   1. `create-ride-payment-order` Edge Function → Razorpay order id + public key id
 *   2. Razorpay Checkout on the phone (UPI / card / net banking)
 *   3. `razorpay-webhook` marks the payment captured (the app only shows "processing"
 *      until the server confirms; the checkout callback is never trusted).
 * To go live, replace `payRideOnline` with: Edge Function call → `react-native-razorpay`
 * `RazorpayCheckout.open(...)` → poll / Realtime on `bookings.ride_payment_status`.
 */

import { paiseSchema } from "@workspace/shared/schemas"

/** Razorpay's smallest order is ₹1 (100 paise). */
export const MIN_PAYMENT_PAISE = 100

/** Whole paise, at least ₹1. Same rule the Edge Function will enforce. */
export const ridePaymentAmountSchema = paiseSchema.min(
  MIN_PAYMENT_PAISE,
  "Amount must be at least ₹1."
)

export type OnlineMethod = "upi" | "card" | "netbanking"
export type PaymentMethod = OnlineMethod | "cash"

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Net Banking",
  cash: "Cash to driver",
}

export type RidePaymentResult = {
  method: PaymentMethod
  /** Razorpay payment id (`pay_…`) for online payments; absent for cash. */
  paymentId?: string
  paidAt: Date
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const randomId = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 10).toUpperCase()}${Date.now()
    .toString(36)
    .slice(-4)
    .toUpperCase()}`

/** Mock: create order → checkout → server confirmation. Throws on failure. */
export async function payRideOnline(opts: {
  bookingId: string
  amountPaise: number
  method: OnlineMethod
  /** Dev only: make this attempt fail to test the error state. */
  simulateFailure?: boolean
}): Promise<RidePaymentResult> {
  if (!opts.bookingId.trim()) throw new Error("Booking not found.")
  const amount = ridePaymentAmountSchema.safeParse(opts.amountPaise)
  if (!amount.success) {
    throw new Error(amount.error.issues[0]?.message ?? "Invalid amount.")
  }
  await wait(1800)
  if (opts.simulateFailure) {
    throw new Error(
      "Payment was not completed. No money was taken. Please try again."
    )
  }
  return {
    method: opts.method,
    paymentId: randomId("pay"),
    paidAt: new Date(),
  }
}
