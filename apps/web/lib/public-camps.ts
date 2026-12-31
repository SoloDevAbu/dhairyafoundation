import "server-only"

import { createClient } from "@supabase/supabase-js"
import type { Database } from "@workspace/shared"

import { CAMP_COLUMNS, toCamp, upcomingCamps, type Camp } from "@/lib/camps"
import { getPublicEnv } from "@/lib/env"

/**
 * Published camps that have not ended, soonest first. Uses no cookies, so the
 * public pages stay static and refresh with their `revalidate` time. A failed
 * read is logged and shows the "no camps" message instead of an error page.
 */
export async function listUpcomingCamps(): Promise<Camp[]> {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
  const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const now = new Date()
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  const { data, error } = await supabase
    .from("camps")
    .select(CAMP_COLUMNS)
    .eq("published", true)
    .gte("date", today)
    .order("date")
    .order("start_time")
    .limit(100)
  if (error) {
    console.error("Could not load camps", error.code, error.message)
    return []
  }
  return upcomingCamps(data.map(toCamp), now)
}
