// Sample data for the admin Finance: Razorpay donations, rider fees, payouts.
// TODO(data): load from Supabase (razorpay_payments synced by webhook,
// receipts_80g, rider_payouts).

import type { Tone } from "@/lib/admin-dashboard-content"

/** Month-to-date totals in INR. */
export const FINANCE_SUMMARY = [
  { label: "Razorpay Donations (Month)", value: 1_842_000 },
  { label: "Rider Registration Fees", value: 119_880 },
  { label: "Pending Driver Payouts", value: 64_200 },
] as const

export type Receipt80GStatus = "issued" | "pan_pending"

export const RECEIPT_80G_META: Record<
  Receipt80GStatus,
  { label: string; tone: Tone }
> = {
  issued: { label: "80G Issued", tone: "success" },
  pan_pending: { label: "PAN Pending", tone: "warning" },
}

export type RazorpayDonation = {
  paymentId: string
  donor: string
  city: string
  /** INR. */
  amount: number
  /** ISO timestamp the payment was captured. */
  capturedAt: string
  status: Receipt80GStatus
  /** 80G receipt number, once issued. */
  receiptNo?: string
}

export const RAZORPAY_DONATIONS: RazorpayDonation[] = [
  {
    paymentId: "pay_Q8x19KmL22",
    donor: "Anand Deshmukh",
    city: "Yavatmal",
    amount: 5_000,
    capturedAt: "2026-12-07T10:24:00Z",
    status: "issued",
    receiptNo: "80G/2026-27/0412",
  },
  {
    paymentId: "pay_Q8x14NpZ09",
    donor: "Priya Kulkarni",
    city: "Pune",
    amount: 1_000,
    capturedAt: "2026-12-07T08:02:00Z",
    status: "pan_pending",
  },
]
