"use server"

import { revalidatePath } from "next/cache"
import {
  adminRecordCommissionSettlementSchema,
  adminReviewDriverSchema,
  adminReviewRiderApplicationSchema,
  adminSetRiderStatusSchema,
  adminVerifyRiderDocumentSchema,
  type AdminRecordCommissionSettlementInput,
  type AdminReviewDriverInput,
  type AdminReviewRiderApplicationInput,
  type AdminSetRiderStatusInput,
  type AdminVerifyRiderDocumentInput,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type RiderActionResult = { ok: true } | { error: string }

/** First validation message from a failed `safeParse`. */
const firstIssue = (error: { issues: { message: string }[] }) =>
  error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR")

function rpcError(error: { message: string } | null) {
  if (!error) return null
  const code = parseRpcError(error)?.code ?? "INTERNAL_ERROR"
  return getErrorMessage(code)
}

/**
 * Refresh the admin pages that show rider data, including the sidebar's
 * pending-applications badge in the admin layout.
 */
function refreshRiderPages() {
  revalidatePath("/admin", "layout")
}

/**
 * Verify or reject one KYC document (`admin_verify_rider_document`). A reason
 * is required to reject; the rider sees it in the app.
 */
export async function verifyRiderDocument(
  input: AdminVerifyRiderDocumentInput
): Promise<RiderActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminVerifyRiderDocumentSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_verify_rider_document", {
    p_document_id: parsed.data.document_id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshRiderPages()
  return { ok: true }
}

/**
 * Approve or reject a rider application (`admin_review_rider_application`).
 * Approving makes the applicant an approved rider.
 */
export async function reviewRiderApplication(
  input: AdminReviewRiderApplicationInput
): Promise<RiderActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminReviewRiderApplicationSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_review_rider_application", {
    p_application_id: parsed.data.application_id,
    p_decision: parsed.data.decision,
    p_reason: parsed.data.reason ?? undefined,
    p_linked_user_id: parsed.data.linked_user_id ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshRiderPages()
  return { ok: true }
}

/**
 * Decide a V2 driver application with every per-item decision in one step
 * (`admin_review_driver`). Approval needs every item approved.
 */
export async function reviewDriver(
  input: AdminReviewDriverInput
): Promise<RiderActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminReviewDriverSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_review_driver", {
    p_application_id: parsed.data.application_id,
    p_decisions: parsed.data.decisions,
    p_reason: parsed.data.reason ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshRiderPages()
  return { ok: true }
}

/**
 * Suspend or reactivate an approved rider (`admin_set_rider_status`).
 * Suspending takes them offline at once.
 */
export async function setRiderStatus(
  input: AdminSetRiderStatusInput
): Promise<RiderActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminSetRiderStatusSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_set_rider_status", {
    p_rider_id: parsed.data.rider_id,
    p_approval_status: parsed.data.approval_status,
    p_reason: parsed.data.reason ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshRiderPages()
  return { ok: true }
}

/**
 * Record dues a driver paid in cash
 * (`admin_record_rider_commission_settlement`, audited). Clearing all dues
 * ends a dues block.
 */
export async function recordSettlement(
  input: AdminRecordCommissionSettlementInput
): Promise<RiderActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminRecordCommissionSettlementSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc(
    "admin_record_rider_commission_settlement",
    {
      p_rider_id: parsed.data.rider_id,
      p_amount_paise: parsed.data.amount_paise,
      p_notes: parsed.data.notes,
    }
  )
  if (error) {
    const failure = parseRpcError(error)
    // The backend explains amount problems (more than the dues, no dues).
    return {
      error:
        failure?.code === "VALIDATION_ERROR" || failure?.code === "CONFLICT"
          ? failure.message
          : getErrorMessage(failure?.code ?? "INTERNAL_ERROR"),
    }
  }

  refreshRiderPages()
  return { ok: true }
}
