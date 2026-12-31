import "server-only"

import { createClient } from "@/lib/supabase/server"

import { VOLUNTEER_COLUMNS, type VolunteerApplication } from "./volunteers-meta"

/** The latest 1,000 volunteer applications, newest first. */
export async function listVolunteers(): Promise<
  VolunteerApplication[] | { error: true }
> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("volunteer_applications")
    .select(VOLUNTEER_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(1000)
  return error ? { error: true } : (data as VolunteerApplication[])
}

/** Applications waiting for a decision, for the sidebar badge. */
export async function countPendingVolunteers(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("volunteer_applications")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
  return error ? null : (count ?? 0)
}
