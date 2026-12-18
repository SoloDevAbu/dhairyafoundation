"use server"

import { revalidatePath } from "next/cache"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

import { CHECKLIST_ITEMS } from "./aid-meta"

export type AidActionResult = { ok: true } | { error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFERENCE = /^AID-\d{4}-\d{4,}$/
const invalid = (message?: string): AidActionResult => ({
  error: message ?? getErrorMessage("VALIDATION_ERROR"),
})

/** Backend message for domain errors we raise ourselves (they are written for admins). */
function rpcError(error: { message: string } | null): string | null {
  if (!error) return null
  const parsed = parseRpcError(error)
  if (!parsed) return null
  return parsed.code === "INTERNAL_ERROR"
    ? getErrorMessage("INTERNAL_ERROR")
    : parsed.message || getErrorMessage(parsed.code)
}

async function run(
  ref: string,
  call: (
    supabase: Awaited<ReturnType<typeof createClient>>
  ) => PromiseLike<{ error: { message: string } | null }>
): Promise<AidActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!REFERENCE.test(ref)) return invalid()
  const supabase = await createClient()
  const { error } = await call(supabase)
  const message = rpcError(error)
  if (message) return { error: message }
  revalidatePath(`/admin/aid-applications/${ref}`)
  revalidatePath("/admin/aid-applications")
  return { ok: true }
}

const CHECKLIST_KEYS: readonly string[] = CHECKLIST_ITEMS.map((c) => c.key)

export async function setAidChecklistItem(input: {
  id: string
  reference: string
  key: string
  done: boolean
}): Promise<AidActionResult> {
  if (!UUID.test(input.id) || !CHECKLIST_KEYS.includes(input.key))
    return invalid()
  return run(input.reference, (s) =>
    s.rpc("admin_set_aid_checklist_item", {
      p_id: input.id,
      p_key: input.key,
      p_done: input.done === true,
    })
  )
}

export async function reviewAidDocument(input: {
  documentId: string
  reference: string
  status: "verified" | "rejected" | "pending"
}): Promise<AidActionResult> {
  if (
    !UUID.test(input.documentId) ||
    !["verified", "rejected", "pending"].includes(input.status)
  )
    return invalid()
  return run(input.reference, (s) =>
    s.rpc("admin_review_aid_document", {
      p_document_id: input.documentId,
      p_status: input.status,
    })
  )
}

export async function updateAidStatus(input: {
  id: string
  reference: string
  status: "under_verification" | "committee_review" | "closed"
  notes?: string
}): Promise<AidActionResult> {
  const notes = input.notes?.trim() ?? ""
  if (
    !UUID.test(input.id) ||
    !["under_verification", "committee_review", "closed"].includes(input.status)
  )
    return invalid()
  if (notes.length > 1000)
    return invalid("Notes must be 1000 characters or fewer.")
  return run(input.reference, (s) =>
    s.rpc("admin_update_aid_application_status", {
      p_id: input.id,
      p_status: input.status,
      p_notes: notes || undefined,
    })
  )
}

export async function recordAidDecision(input: {
  id: string
  reference: string
  decision: "approved" | "partially_approved" | "rejected"
  /** Rupees; ignored when rejecting. */
  amount: number | null
  notes: string
}): Promise<AidActionResult> {
  const notes = input.notes.trim()
  if (
    !UUID.test(input.id) ||
    !["approved", "partially_approved", "rejected"].includes(input.decision)
  )
    return invalid()
  if (notes.length > 1000)
    return invalid("Notes must be 1000 characters or fewer.")
  const rejecting = input.decision === "rejected"
  if (
    !rejecting &&
    (!Number.isInteger(input.amount) || (input.amount ?? 0) <= 0)
  )
    return invalid("Enter the sanctioned amount in whole rupees.")
  return run(input.reference, (s) =>
    s.rpc("admin_record_aid_decision", {
      p_id: input.id,
      p_decision: input.decision,
      p_approved_amount_paise: rejecting ? 0 : (input.amount ?? 0) * 100,
      p_notes: notes,
    })
  )
}

export async function recordAidPayment(input: {
  id: string
  reference: string
  /** Rupees. */
  amount: number
  bankReference: string
  paidOn: string
}): Promise<AidActionResult> {
  const bankReference = input.bankReference.trim()
  if (!UUID.test(input.id)) return invalid()
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    return invalid("Enter the amount paid in whole rupees.")
  if (bankReference.length < 3 || bankReference.length > 80)
    return invalid("Enter the bank / UTR reference.")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn))
    return invalid("Choose the payment date.")
  return run(input.reference, (s) =>
    s.rpc("admin_record_aid_payment", {
      p_id: input.id,
      p_amount_paise: input.amount * 100,
      p_reference: bankReference,
      p_paid_on: input.paidOn,
    })
  )
}
