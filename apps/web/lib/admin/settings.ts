import "server-only"

import type { IntakeMode } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

import type { SettingsValues } from "./settings-meta"

export type ServiceSettings = {
  values: SettingsValues
  intakeMode: IntakeMode
  updatedAt: string
  /** Null when a system job made the last change. */
  updatedBy: string | null
}

/** The one settings row, with who changed it last. Null when unavailable. */
export async function getServiceSettings(): Promise<ServiceSettings | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("service_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle()
  if (error || !data) return null

  const { data: admin } = data.updated_by
    ? await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", data.updated_by)
        .maybeSingle()
    : { data: null }
  return {
    values: data as unknown as SettingsValues,
    intakeMode: data.intake_mode,
    updatedAt: data.updated_at,
    updatedBy: admin?.full_name || null,
  }
}

/** Old-system bookings that are not finished yet. Null when unavailable. */
export async function countOpenLegacyBookings(): Promise<number | null> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .neq("dispatch_mode", "user_selected")
    .in("status", [
      "requested",
      "offering",
      "accepted",
      "arrived_at_pickup",
      "in_progress",
    ])
  return error ? null : (count ?? 0)
}
