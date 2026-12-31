"use server"

import { revalidatePath } from "next/cache"
import {
  adminUpdateComplaintSchema,
  type AdminUpdateComplaintInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type ComplaintActionResult = { ok: true } | { error: string }

/**
 * Change a complaint's status, answer or owner (`admin_update_complaint`).
 * Resolved and dismissed are final; the RPC notifies the reporter when the
 * status changes and writes `audit_logs`.
 */
export async function updateComplaint(
  input: AdminUpdateComplaintInput
): Promise<ComplaintActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateComplaintSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_complaint", {
    p_complaint_id: parsed.data.complaint_id,
    p_status: parsed.data.status,
    p_resolution_notes: parsed.data.resolution_notes ?? undefined,
    p_assigned_to: parsed.data.assigned_to ?? undefined,
  })
  if (error) {
    return {
      error: getErrorMessage(parseRpcError(error)?.code ?? "INTERNAL_ERROR"),
    }
  }

  revalidatePath("/admin", "layout")
  return { ok: true }
}
