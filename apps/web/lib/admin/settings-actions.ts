"use server"

import { revalidatePath } from "next/cache"

import {
  adminUpdateServiceSettingsSchema,
  type AdminUpdateServiceSettingsInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type SettingsActionResult =
  { ok: true; blocked: number; unblocked: number } | { error: string }

/** Saves only the given settings; the backend keeps the rest and logs it. */
export async function saveServiceSettings(
  input: AdminUpdateServiceSettingsInput
): Promise<SettingsActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateServiceSettingsSchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_update_service_settings", {
    p_payload: parsed.data,
  })
  if (error)
    return {
      error: getErrorMessage(parseRpcError(error)?.code ?? "INTERNAL_ERROR"),
    }

  // Commission, booking mode and limits show on other admin pages too.
  revalidatePath("/admin", "layout")
  const result = data as {
    riders_reblocked_count?: number
    riders_unblocked_count?: number
  } | null
  return {
    ok: true,
    blocked: result?.riders_reblocked_count ?? 0,
    unblocked: result?.riders_unblocked_count ?? 0,
  }
}
