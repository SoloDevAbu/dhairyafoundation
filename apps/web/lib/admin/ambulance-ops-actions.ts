"use server"

import { revalidatePath } from "next/cache"
import {
  adminRecordNoShowSchema,
  cancelBookingSchema,
  type AdminRecordNoShowInput,
  type CancelBookingInput,
} from "@workspace/shared"

import { callEdgeFunction } from "@/lib/api/edge-function"
import { getErrorMessage } from "@/lib/api/error-messages"
import { createIdempotencyKey } from "@/lib/api/idempotency"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type OpsActionResult = { ok: true } | { error: string }

/**
 * Cancel a booking before transport starts. Goes through the `cancel-booking`
 * Edge Function so both people are notified.
 */
export async function cancelBooking(
  input: CancelBookingInput
): Promise<OpsActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = cancelBookingSchema.safeParse(input)
  if (!parsed.success || !parsed.data.reason) {
    return { error: getErrorMessage("VALIDATION_ERROR") }
  }

  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) return { error: getErrorMessage("AUTH_REQUIRED") }

  const result = await callEdgeFunction("cancel-booking", {
    body: parsed.data,
    accessToken: session.access_token,
    idempotencyKey: parsed.data.idempotency_key ?? createIdempotencyKey(),
    init: { cache: "no-store" },
  })
  if (!result.ok) return { error: getErrorMessage(result.error.code) }

  revalidatePath("/admin", "layout")
  return { ok: true }
}

/** Record that the user did not come, with contact evidence. */
export async function recordNoShow(
  input: AdminRecordNoShowInput
): Promise<OpsActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminRecordNoShowSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_record_no_show", {
    p_booking_id: parsed.data.booking_id,
    p_evidence: parsed.data.evidence,
    p_idempotency_key: parsed.data.idempotency_key ?? undefined,
  })
  if (error) {
    return {
      error: getErrorMessage(parseRpcError(error)?.code ?? "INTERNAL_ERROR"),
    }
  }

  revalidatePath("/admin", "layout")
  return { ok: true }
}
