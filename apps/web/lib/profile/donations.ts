import "server-only"

import type { DonationStatus } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

/** One of the signed-in user's own money donations. */
export type MyDonation = {
  id: string
  orderId: string
  amountPaise: number
  status: DonationStatus
  createdAt: string
  receiptNumber: string | null
}

const LATEST = 20

/** The user's latest donations, newest first. Null when the read fails. */
export async function getMyDonations(
  userId: string
): Promise<MyDonation[] | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("donations")
    .select(
      "id, razorpay_order_id, amount_paise, status, created_at, receipt_number"
    )
    // Admins can read every donation: always keep to this user's own.
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(LATEST)
  if (error) return null
  return data.map((d) => ({
    id: d.id,
    orderId: d.razorpay_order_id,
    amountPaise: d.amount_paise,
    status: d.status,
    createdAt: d.created_at,
    receiptNumber: d.receipt_number,
  }))
}
