import {
  type ApiResult,
  callFunction,
  pgFailure,
  submitOnce,
} from "@/services/api"
import { supabase } from "@/services/supabase"

/**
 * NGO commission a driver owes on cash trips (docs/architecture.md, commission
 * settlement). The server sets the amount and only the Razorpay webhook marks
 * a payment as received; the app never does.
 */

/** Razorpay's smallest order is ₹1. */
export const MIN_ONLINE_PAISE = 100

/** Key the staging backend returns while no real Razorpay keys are set. */
const DEMO_RAZORPAY_KEY = "rzp_test_demo"

export type CommissionOrder = {
  settlementId: string
  orderId: string
  keyId: string
  amountPaise: number
}

type OrderRow = {
  settlement_id: string
  razorpay_order_id: string
  razorpay_key_id: string
  amount_paise: number
}

/** Order for the full dues. The server reuses an open order for the same amount. */
export async function createCommissionOrder(
  duesPaise: number
): Promise<ApiResult<CommissionOrder>> {
  const r = await submitOnce(`commission:${duesPaise}`, (key) =>
    callFunction<OrderRow>("create-commission-settlement-order", {}, key)
  )
  if (!r.ok) return r
  return {
    ok: true,
    data: {
      settlementId: r.data.settlement_id,
      orderId: r.data.razorpay_order_id,
      keyId: r.data.razorpay_key_id,
      amountPaise: r.data.amount_paise,
    },
  }
}

/**
 * `submitted` = the driver finished checkout; wait for the server to confirm.
 * `demo` / `unavailable` = no payment window was opened, no money moved.
 */
export type CheckoutResult = "submitted" | "closed" | "demo" | "unavailable"

/**
 * Opens Razorpay Checkout for an order.
 * TODO(payments): the Razorpay SDK is not installed yet. When it is, open it
 * here with `order.keyId` and `order.orderId`, and return `submitted` or
 * `closed`. The screen already handles both.
 */
export async function openCommissionCheckout(
  order: CommissionOrder
): Promise<CheckoutResult> {
  return order.keyId === DEMO_RAZORPAY_KEY ? "demo" : "unavailable"
}

export type CommissionPayment = {
  id: string
  amountPaise: number
  ridesCovered: number
  online: boolean
  status: "processing" | "paid" | "failed" | "refunded"
  at: number
}

const STATUS: Record<string, CommissionPayment["status"]> = {
  authorized: "processing",
  captured: "paid",
  failed: "failed",
  refunded: "refunded",
}

/**
 * This driver's payments, newest first. Orders that were only opened
 * (`created`) or replaced by a newer amount are not payments, so they are
 * left out.
 */
export async function listCommissionPayments(
  riderId: string
): Promise<ApiResult<CommissionPayment[]>> {
  const { data, error } = await supabase
    .from("rider_commission_settlements")
    .select(
      "id, amount_paise, rides_covered_count, settlement_method, status, paid_at, created_at"
    )
    .eq("rider_id", riderId)
    .neq("status", "created")
    .or(
      "failure_reason.is.null,failure_reason.neq.superseded_by_updated_dues"
    )
    .order("created_at", { ascending: false })
    .limit(20)
  if (error) return pgFailure(error)
  return {
    ok: true,
    data: data.map((s) => ({
      id: s.id,
      amountPaise: s.amount_paise,
      ridesCovered: s.rides_covered_count,
      online: s.settlement_method === "razorpay_online",
      status: STATUS[s.status] ?? "processing",
      at: Date.parse(s.paid_at ?? s.created_at),
    })),
  }
}
