import "server-only"

import { DONATION_PRESET_AMOUNTS } from "@workspace/shared/constants"

import { getPublicEnv } from "@/lib/env"

const FALLBACK: number[] = [...DONATION_PRESET_AMOUNTS]

/**
 * Suggested amounts in rupees from the NGO's settings. Read without cookies
 * and cached for an hour, so the donate page stays static. Falls back to the
 * built-in list.
 */
export async function getDonationPresets(): Promise<number[]> {
  try {
    const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
    const response = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/public_service_settings?select=donation_preset_amounts_paise`,
      {
        headers: { apikey: supabaseAnonKey },
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(5000),
      }
    )
    if (!response.ok) return FALLBACK
    const rows = (await response.json()) as {
      donation_preset_amounts_paise?: number[]
    }[]
    const rupees = (rows[0]?.donation_preset_amounts_paise ?? [])
      .map((paise) => paise / 100)
      .filter((amount) => Number.isInteger(amount) && amount > 0)
    return rupees.length > 0 ? rupees : FALLBACK
  } catch {
    return FALLBACK
  }
}
