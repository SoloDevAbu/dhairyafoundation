import { donationReceiptSchema, type DonationReceipt } from "@workspace/shared"

import { parseRpcError, type RpcErrorLike } from "@/lib/api/rpc-error"

export const RECEIPT_POLL_MS = 3_000
/** Stop asking on our own after this long. */
export const RECEIPT_WAIT_MS = 60_000

export type ReceiptState =
  | { status: "waiting" }
  /** Still not confirmed after a minute. */
  | { status: "slow" }
  | { status: "error" }
  | { status: "ready"; receipt: DonationReceipt }

export const receiptHref = (donationId: string, orderId: string) =>
  `/donate/receipt?${new URLSearchParams({ d: donationId, o: orderId })}`

/**
 * What the receipt page shows after one `get_donation_receipt` call.
 * `NOT_FOUND` means the payment is not confirmed yet: only the backend's
 * verified webhook confirms a payment, never the browser.
 */
export function receiptState(
  result: { data: unknown; error: RpcErrorLike | null },
  waitedMs: number
): ReceiptState {
  if (!result.error) {
    const receipt = donationReceiptSchema.safeParse(result.data)
    return receipt.success
      ? { status: "ready", receipt: receipt.data }
      : { status: "error" }
  }
  const code = parseRpcError(result.error)?.code
  if (code === "VALIDATION_ERROR") return { status: "error" }
  // A short network problem is treated like "not confirmed yet".
  return { status: waitedMs >= RECEIPT_WAIT_MS ? "slow" : "waiting" }
}
