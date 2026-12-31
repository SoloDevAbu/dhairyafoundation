import "server-only"

import { CAMP_COLUMNS, toCamp, type Camp } from "@/lib/camps"
import { createClient } from "@/lib/supabase/server"

/** Every camp and event, drafts included, latest date first. */
export async function listCamps(): Promise<Camp[] | { error: true }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("camps")
    .select(CAMP_COLUMNS)
    .order("date", { ascending: false })
    .limit(1000)
  return error ? { error: true } : data.map(toCamp)
}
