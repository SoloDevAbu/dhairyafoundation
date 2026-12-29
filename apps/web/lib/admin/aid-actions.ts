"use server"

import { revalidatePath } from "next/cache"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

import { AID_URGENCIES, CHECKLIST_ITEMS, type AidUrgency } from "./aid-meta"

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

type ReviewData = Record<string, string | number | boolean>

/** Every admin step is one action of `admin_review_medical_aid`. */
async function review(
  ref: string,
  id: string,
  action: string,
  data: ReviewData = {}
): Promise<{ ok: true; replacementCode?: string } | { error: string }> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!REFERENCE.test(ref) || !UUID.test(id))
    return { error: getErrorMessage("VALIDATION_ERROR") }
  const supabase = await createClient()
  const { data: result, error } = await supabase.rpc(
    "admin_review_medical_aid",
    { p_id: id, p_action: action, p_data: data }
  )
  const message = rpcError(error)
  if (message) return { error: message }
  revalidatePath(`/admin/aid-applications/${ref}`)
  revalidatePath("/admin/aid-applications")
  const code = (result as { replacement_token?: string } | null)
    ?.replacement_token
  return code ? { ok: true, replacementCode: code } : { ok: true }
}

const CHECKLIST_KEYS: readonly string[] = CHECKLIST_ITEMS.map((c) => c.key)

export async function startAidVerification(input: {
  id: string
  reference: string
  urgency: AidUrgency
}): Promise<AidActionResult> {
  if (!AID_URGENCIES.includes(input.urgency)) return invalid()
  return review(input.reference, input.id, "verify", { urgency: input.urgency })
}

export async function setAidChecklistItem(input: {
  id: string
  reference: string
  key: string
  done: boolean
}): Promise<AidActionResult> {
  if (!UUID.test(input.id) || !CHECKLIST_KEYS.includes(input.key))
    return invalid()
  // The backend stores all checks together, so send the current ones back too.
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("medical_aid_applications")
    .select("checklist")
    .eq("id", input.id)
    .maybeSingle()
  if (error || !data) return { error: getErrorMessage("INTERNAL_ERROR") }
  const current = (data.checklist ?? {}) as Record<string, unknown>
  const checklist = Object.fromEntries(
    CHECKLIST_KEYS.map((key) => [
      key,
      key === input.key ? input.done === true : current[key] === true,
    ])
  )
  return review(input.reference, input.id, "checklist", checklist)
}

/** Rejecting returns a one-time code the family needs to upload a new copy. */
export async function reviewAidDocument(input: {
  id: string
  documentId: string
  reference: string
  status: "verified" | "rejected"
}): Promise<{ ok: true; replacementCode?: string } | { error: string }> {
  if (
    !UUID.test(input.documentId) ||
    !["verified", "rejected"].includes(input.status)
  )
    return { error: getErrorMessage("VALIDATION_ERROR") }
  return review(
    input.reference,
    input.id,
    input.status === "verified" ? "verify_file" : "reject_file",
    { document_id: input.documentId }
  )
}

export async function sendAidToCommittee(input: {
  id: string
  reference: string
}): Promise<AidActionResult> {
  return review(input.reference, input.id, "committee_review")
}

/** Only a paid case can be closed. */
export async function closeAidCase(input: {
  id: string
  reference: string
}): Promise<AidActionResult> {
  return review(input.reference, input.id, "close")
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
  return review(input.reference, input.id, input.decision, {
    ...(rejecting ? {} : { amount_paise: (input.amount ?? 0) * 100 }),
    ...(notes ? { notes } : {}),
  })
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
  return review(input.reference, input.id, "record_hospital_payment", {
    amount_paise: input.amount * 100,
    bank_reference: bankReference,
    paid_on: input.paidOn,
  })
}
