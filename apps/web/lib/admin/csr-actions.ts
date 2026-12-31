"use server"

import { revalidatePath } from "next/cache"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError, type RpcErrorLike } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import {
  CSR_NOTES_MAX,
  CSR_REQUEST_STATUSES,
  isUtr,
  type CsrPayment,
  type CsrRequestStatus,
} from "@/lib/csr-requests"
import { createClient } from "@/lib/supabase/server"

import { indiaDay } from "./disbursement-meta"
import { istDay } from "./ist-day"

export type CsrActionResult = { ok: true } | { error: string }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const UNIQUE_VIOLATION = "23505"

function finish(error: RpcErrorLike | null): CsrActionResult {
  if (error)
    return {
      error:
        error.code === UNIQUE_VIOLATION
          ? "This bank reference is already recorded for another request."
          : getErrorMessage(parseRpcError(error)?.code ?? "INTERNAL_ERROR"),
    }
  // The layout too: the sidebar shows how many are new.
  revalidatePath("/admin", "layout")
  return { ok: true }
}

/**
 * Move a request on, decline it, or save its notes (same status again). Leave
 * out `notes` to keep the saved ones.
 */
export async function updateCsrRequest(
  id: string,
  status: CsrRequestStatus,
  notes?: string
): Promise<CsrActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (
    !UUID.test(id) ||
    !CSR_REQUEST_STATUSES.includes(status) ||
    (notes !== undefined && typeof notes !== "string")
  )
    return { error: getErrorMessage("VALIDATION_ERROR") }
  if (notes && notes.trim().length > CSR_NOTES_MAX)
    return { error: `Keep the notes under ${CSR_NOTES_MAX} characters.` }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_csr_request", {
    p_id: id,
    p_status: status,
    p_notes: notes?.trim(),
  })
  return finish(error)
}

/** Record the company's bank transfer. It cannot be changed afterwards. */
export async function recordCsrPayment(
  id: string,
  payment: CsrPayment
): Promise<CsrActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (
    !UUID.test(id) ||
    !Number.isSafeInteger(payment?.amountPaise) ||
    payment.amountPaise <= 0 ||
    !istDay(payment.receivedOn) ||
    payment.receivedOn > indiaDay(new Date()) ||
    !isUtr(payment.bankReference)
  )
    return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_record_csr_payment", {
    p_id: id,
    p_received_amount_paise: payment.amountPaise,
    p_received_on: payment.receivedOn,
    p_bank_reference: payment.bankReference,
  })
  return finish(error)
}
