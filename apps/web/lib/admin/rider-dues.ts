import "server-only"

import { createClient } from "@/lib/supabase/server"

import type { RiderDues } from "./rider-dues-meta"

export const DUES_ROWS = 50

/** A driver's latest dues entries and payments, newest first. */
export async function getRiderDues(
  riderId: string
): Promise<RiderDues | { error: true }> {
  const supabase = await createClient()
  const [ledger, settlements] = await Promise.all([
    supabase
      .from("rider_commission_ledger")
      .select(
        "id, entry_type, created_at, commission_delta_paise, commission_due_after_paise, rider_net_earnings_delta_paise, unpaid_cash_rides_after, notes, booking:bookings!rider_commission_ledger_booking_id_fkey(id, booking_code)"
      )
      .eq("rider_id", riderId)
      .order("created_at", { ascending: false })
      .limit(DUES_ROWS),
    supabase
      .from("rider_commission_settlements")
      .select(
        "id, settlement_method, amount_paise, status, paid_at, created_at, notes, admin:profiles!rider_commission_settlements_recorded_by_admin_id_fkey(full_name)"
      )
      .eq("rider_id", riderId)
      .order("created_at", { ascending: false })
      .limit(DUES_ROWS),
  ])
  if (ledger.error || settlements.error) return { error: true }

  return {
    ledger: ledger.data.map((e) => ({
      id: e.id,
      type: e.entry_type,
      createdAt: e.created_at,
      commissionDeltaPaise: e.commission_delta_paise,
      dueAfterPaise: e.commission_due_after_paise,
      earningsDeltaPaise: e.rider_net_earnings_delta_paise,
      unpaidRidesAfter: e.unpaid_cash_rides_after,
      notes: e.notes,
      booking: e.booking
        ? { id: e.booking.id, code: e.booking.booking_code }
        : null,
    })),
    settlements: settlements.data.map((s) => ({
      id: s.id,
      method: s.settlement_method,
      amountPaise: s.amount_paise,
      status: s.status,
      at: s.paid_at ?? s.created_at,
      recordedBy: s.admin?.full_name || null,
      notes: s.notes,
    })),
  }
}
