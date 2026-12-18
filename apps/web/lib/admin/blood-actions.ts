"use server"

import { revalidatePath } from "next/cache"
import {
  adminBroadcastBloodRequestSchema,
  adminUpdateBloodDonorSchema,
  adminUpdateBloodRequestSchema,
  adminUpdateContactEnquirySchema,
  type AdminBroadcastBloodRequestInput,
  type AdminUpdateBloodDonorInput,
  type AdminUpdateBloodRequestInput,
} from "@workspace/shared"

import { callEdgeFunction } from "@/lib/api/edge-function"
import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

export type BloodActionResult = { ok: true } | { error: string }

export type BroadcastSummary = {
  broadcasted: boolean
  reason?: string
  notified_users_count: number
  fcm_sent_count: number
  sms_sent_count: number
  failed_count: number
}

export type BroadcastResult =
  { ok: true; summary: BroadcastSummary } | { error: string }

const firstIssue = (error: { issues: { message: string }[] }) =>
  error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR")

function rpcError(error: { message: string } | null) {
  if (!error) return null
  const code = parseRpcError(error)?.code ?? "INTERNAL_ERROR"
  return getErrorMessage(code)
}

/** Refresh every admin page that shows blood data, and the sidebar badges. */
function refreshBloodPages() {
  revalidatePath("/admin", "layout")
}

/**
 * Change a blood request's status and notes (`admin_update_blood_request`).
 * Fulfilled, cancelled and expired are final; the RPC writes `audit_logs`.
 */
export async function updateBloodRequest(
  input: AdminUpdateBloodRequestInput
): Promise<BloodActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateBloodRequestSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_blood_request", {
    p_request_id: parsed.data.request_id,
    p_status: parsed.data.status,
    p_admin_notes: parsed.data.admin_notes ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshBloodPages()
  return { ok: true }
}

/**
 * Send (or resend) the emergency push + SMS alert for a request through the
 * `admin-broadcast-blood-request` Edge Function. Resending needs a reason.
 */
export async function broadcastBloodRequest(
  input: AdminBroadcastBloodRequestInput
): Promise<BroadcastResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminBroadcastBloodRequestSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()
  if (!session) return { error: getErrorMessage("AUTH_REQUIRED") }

  const response = await callEdgeFunction<BroadcastSummary>(
    "admin-broadcast-blood-request",
    {
      body: parsed.data,
      accessToken: session.access_token,
      init: { cache: "no-store" },
    }
  )
  if (!response.ok) {
    if (response.error.code === "CONFLICT") {
      return {
        error:
          "An alert was already sent for this request. Use Resend and give a reason.",
      }
    }
    return { error: getErrorMessage(response.error.code) }
  }

  refreshBloodPages()
  return { ok: true, summary: response.data }
}

/**
 * Verify a donor, pause or resume them, or record a donation date
 * (`admin_update_blood_donor`, audited).
 */
export async function updateBloodDonor(
  input: AdminUpdateBloodDonorInput
): Promise<BloodActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateBloodDonorSchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_blood_donor", {
    p_donor_id: parsed.data.donor_id,
    p_is_verified: parsed.data.is_verified,
    p_is_available: parsed.data.is_available,
    p_last_donated_on: parsed.data.last_donated_on ?? undefined,
    p_notes: parsed.data.notes ?? undefined,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshBloodPages()
  return { ok: true }
}

/** Mark a contact enquiry responded or closed (`admin_update_contact_enquiry`). */
export async function updateEnquiryStatus(input: {
  enquiry_id: string
  status: "open" | "responded" | "closed"
}): Promise<BloodActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const parsed = adminUpdateContactEnquirySchema.safeParse(input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_contact_enquiry", {
    p_enquiry_id: parsed.data.enquiry_id,
    p_status: parsed.data.status,
  })
  const message = rpcError(error)
  if (message) return { error: message }

  refreshBloodPages()
  return { ok: true }
}
