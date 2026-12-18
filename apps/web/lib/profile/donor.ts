import "server-only"

import type { BloodGroup } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

/** The signed-in user's own `blood_donors` row (RLS: own row only). */
export type MyDonorRecord = {
  id: string
  blood_group: BloodGroup
  city_area: string
  is_available: boolean
  is_verified: boolean
  last_donated_on: string | null
}

/** `null` when the user has not registered as a donor (or the read fails). */
export async function getMyDonorRecord(
  userId: string
): Promise<MyDonorRecord | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("blood_donors")
    .select(
      "id, blood_group, city_area, is_available, is_verified, last_donated_on"
    )
    .eq("user_id", userId)
    .maybeSingle()
  if (error || !data) return null
  return data
}
