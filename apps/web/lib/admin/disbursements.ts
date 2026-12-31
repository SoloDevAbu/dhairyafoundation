import "server-only"

import { createClient } from "@/lib/supabase/server"

import {
  byPaymentOrder,
  toDisbursement,
  type Disbursement,
} from "./disbursement-meta"

/** The API returns at most this many rows per request. */
const BATCH = 1000

/**
 * Every approved or paid aid case. All rows are loaded, not one page, because
 * the totals and the export need them; there are only a few per month.
 */
export async function listDisbursements(): Promise<
  Disbursement[] | { error: true }
> {
  const supabase = await createClient()
  const rows: Disbursement[] = []
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await supabase
      .from("medical_aid_applications")
      .select(
        "reference, patient_name, hospital_name, hospital_city, status, approved_amount_paise, paid_amount_paise, bank_reference, paid_on, updated_at"
      )
      .in("status", ["approved", "partially_approved", "paid", "closed"])
      .order("id")
      .range(from, from + BATCH - 1)
    if (error) return { error: true }
    rows.push(...data.map(toDisbursement))
    if (data.length < BATCH) break
  }
  return rows.sort(byPaymentOrder)
}
