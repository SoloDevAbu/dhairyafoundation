/** Driver dues: types, labels and small pure helpers. */

import type {
  CommissionLedgerEntryType,
  CommissionSettlementMethod,
  PaymentStatus,
} from "@workspace/shared"

export const LEDGER_LABELS: Record<CommissionLedgerEntryType, string> = {
  cash_ride_commission: "Commission on a cash trip",
  online_ride_commission: "Online trip",
  settlement_payment: "Dues paid",
  admin_adjustment: "Adjusted by admin",
}

export const SETTLEMENT_METHOD_LABELS: Record<
  CommissionSettlementMethod,
  string
> = {
  razorpay_online: "Online (Razorpay)",
  admin_manual: "Recorded by admin",
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  created: "Not paid",
  authorized: "Processing",
  captured: "Received",
  failed: "Failed",
  refunded: "Refunded",
}

export type LedgerEntry = {
  id: string
  type: CommissionLedgerEntryType
  createdAt: string
  commissionDeltaPaise: number
  dueAfterPaise: number
  earningsDeltaPaise: number
  unpaidRidesAfter: number
  notes: string | null
  booking: { id: string; code: string } | null
}

export type Settlement = {
  id: string
  method: CommissionSettlementMethod
  amountPaise: number
  status: PaymentStatus
  at: string
  recordedBy: string | null
  notes: string | null
}

export type RiderDues = {
  ledger: LedgerEntry[]
  settlements: Settlement[]
}

/** "+₹200" or "-₹200". */
export const signed = (paise: number, format: (paise: number) => string) =>
  paise === 0 ? "—" : `${paise > 0 ? "+" : "-"}${format(Math.abs(paise))}`
