import "server-only"

import { createClient } from "@/lib/supabase/server"

import { toReportCase, type AidReportCase } from "./aid-report-meta"

/** The API returns at most this many rows per request. */
const BATCH = 1000

/** Every aid application, without personal details, for the yearly report. */
export async function listAidReportCases(): Promise<
  AidReportCase[] | { error: true }
> {
  const supabase = await createClient()
  const cases: AidReportCase[] = []
  for (let from = 0; ; from += BATCH) {
    const { data, error } = await supabase
      .from("medical_aid_applications")
      .select(
        "reference, status, decision, hospital_name, hospital_city, amount_requested_paise, approved_amount_paise, paid_amount_paise, bank_reference, paid_on, created_at"
      )
      .order("id")
      .range(from, from + BATCH - 1)
    if (error) return { error: true }
    cases.push(...data.map(toReportCase))
    if (data.length < BATCH) break
  }
  return cases
}
