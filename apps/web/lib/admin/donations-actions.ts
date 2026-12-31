"use server"

import { revalidatePath } from "next/cache"
import { reconcileRazorpayOrderSchema } from "@workspace/shared"

import { callEdgeFunction } from "@/lib/api/edge-function"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

import { listAllDonations } from "./donations"
import {
  DONATION_EXPORT_HEADER,
  DONATION_STATUS_META,
  DONATION_TABS,
  maskPan,
  type DonationFilter,
} from "./donations-meta"
import { formatDay } from "./rider-meta"

/**
 * Ask Razorpay what happened to an unfinished donation
 * (`reconcile-razorpay-order`). The backend updates the donation if needed.
 */
export async function reconcileDonation(
  orderId: string
): Promise<{ ok: true; status: string } | { error: string }> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = reconcileRazorpayOrderSchema.safeParse({
    entity_type: "donation",
    razorpay_order_id: orderId,
  })
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) return { error: getErrorMessage("AUTH_REQUIRED") }

  const result = await callEdgeFunction<{ status: string }>(
    "reconcile-razorpay-order",
    {
      body: parsed.data,
      accessToken: session.access_token,
      init: { cache: "no-store" },
    }
  )
  if (!result.ok) return { error: getErrorMessage(result.error.code) }

  revalidatePath("/admin", "layout")
  return { ok: true, status: result.data.status }
}

/** Rows for the export file: every match, with the PAN masked. */
export async function exportDonations(
  filter: DonationFilter
): Promise<(string | number)[][] | { error: string }> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!DONATION_TABS.some((t) => t.value === filter.tab)) {
    return { error: getErrorMessage("VALIDATION_ERROR") }
  }

  const donations = await listAllDonations(filter)
  if (!donations) return { error: getErrorMessage("INTERNAL_ERROR") }
  return [
    DONATION_EXPORT_HEADER,
    ...donations.map((d) => [
      formatDay(d.capturedAt ?? d.createdAt),
      d.donor,
      d.amountPaise / 100,
      d.requires80g ? "Yes" : "No",
      maskPan(d.pan) ?? "",
      DONATION_STATUS_META[d.status].label,
      d.receiptNumber ?? "",
      d.orderId,
      d.paymentId ?? "",
    ]),
  ]
}
