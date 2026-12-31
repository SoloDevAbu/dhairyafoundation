import { SITE } from "@/lib/site-content"

/**
 * Opens Razorpay Checkout. The script is loaded by the donate form with
 * `next/script`; there is no npm package and no secret in the browser.
 */
export const RAZORPAY_SCRIPT_SRC =
  "https://checkout.razorpay.com/v1/checkout.js"

type CheckoutOptions = {
  key: string
  order_id: string
  amount: number
  currency: string
  name: string
  prefill: { name?: string; email?: string; contact?: string }
  handler: () => void
  modal: { ondismiss: () => void }
}

declare global {
  interface Window {
    Razorpay?: new (options: CheckoutOptions) => { open: () => void }
  }
}

/** False when the Razorpay script has not loaded. */
export function openRazorpayCheckout({
  onPaid,
  onDismiss,
  ...options
}: Omit<CheckoutOptions, "name" | "handler" | "modal"> & {
  /**
   * The payment window reported success. This is not proof of payment: the
   * receipt page waits for the backend.
   */
  onPaid: () => void
  onDismiss: () => void
}): boolean {
  if (!window.Razorpay) return false
  new window.Razorpay({
    ...options,
    name: SITE.legalName,
    handler: onPaid,
    modal: { ondismiss: onDismiss },
  }).open()
  return true
}
