"use server"

import { revalidatePath } from "next/cache"
import {
  adminUpdateAccountStatusSchema,
  type AdminUpdateAccountStatusInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type StatusActionResult = { ok: true } | { error: string }

/**
 * Suspend, deactivate or reactivate an account through the audited
 * `admin_update_account_status` RPC. Re-checks admin access: a layout check
 * does not protect Server Actions.
 */
export async function updateAccountStatus(
  input: AdminUpdateAccountStatusInput
): Promise<StatusActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateAccountStatusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }
  if (parsed.data.target_user_id === check.context.profile.id) {
    return { error: "You cannot change your own account status." }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_account_status", {
    p_target_user_id: parsed.data.target_user_id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason,
  })
  if (error) {
    const code = parseRpcError(error)?.code ?? "INTERNAL_ERROR"
    return { error: getErrorMessage(code) }
  }

  revalidatePath("/admin/users")
  revalidatePath(`/admin/users/${parsed.data.target_user_id}`)
  return { ok: true }
}
