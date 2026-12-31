"use server"

import { revalidatePath } from "next/cache"
import {
  adminResolveFareDisputeSchema,
  type AdminResolveFareDisputeInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type DisputeActionResult = { ok: true } | { error: string }

/**
 * Record a decision on a fare dispute (`admin_resolve_fare_dispute`, audited).
 * It never changes a fare, and a resolved dispute cannot be reopened.
 */
export async function updateFareDispute(
  input: AdminResolveFareDisputeInput
): Promise<DisputeActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminResolveFareDisputeSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_resolve_fare_dispute", {
    p_booking_id: parsed.data.booking_id,
    p_status: parsed.data.status,
    p_notes: parsed.data.notes,
  })
  if (error) {
    const code = parseRpcError(error)?.code ?? "INTERNAL_ERROR"
    return {
      error:
        code === "INVALID_STATE_TRANSITION"
          ? "This dispute is already resolved. Please refresh the page."
          : getErrorMessage(code),
    }
  }

  revalidatePath("/admin", "layout")
  return { ok: true }
}
