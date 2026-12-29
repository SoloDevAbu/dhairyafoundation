import { FunctionsHttpError } from "@supabase/supabase-js"
import type {
  BloodGroup,
  BloodRequestStatus,
  BloodRequestUrgency,
} from "@workspace/shared/constants"
import type { PublicBloodRequestInput } from "@workspace/shared/schemas"

import { type ApiResult, pgFailure } from "@/services/api"
import { supabase } from "@/services/supabase"

/** What `public-blood-request` returns (same as the website reads). */
export type BloodRequestCreated = {
  blood_request_id: string
  status: string
  urgency: string
  emergency_broadcast?: {
    broadcasted: boolean
    reason?: string
    notified_users_count?: number
  }
}

export type BloodRequestResult =
  | { ok: true; data: BloodRequestCreated }
  | {
      ok: false
      code: string
      message: string
      fieldErrors: Record<string, string>
    }

const MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: "Please check the highlighted details and try again.",
  TURNSTILE_FAILED:
    "The security check failed. Please try again, or call the helpline.",
  RATE_LIMIT_EXCEEDED:
    "Too many requests. Please wait a few minutes, or call the helpline.",
  NETWORK:
    "We couldn't reach the server. Check your internet, or call the helpline.",
}

const messageFor = (code: string) =>
  MESSAGES[code] ??
  "We couldn't send your request. Please try again, or call the helpline."

/**
 * Sends a blood request through the same Edge Function as the website, so
 * the row, donor alerts and admin view are identical. The signed-in user's
 * session is sent automatically, which links the request to the account.
 * `turnstileToken` is required by the backend today (see W07 spec note).
 */
export async function createBloodRequest(
  input: PublicBloodRequestInput,
  turnstileToken?: string
): Promise<BloodRequestResult> {
  try {
    const { data, error } = await supabase.functions.invoke(
      "public-blood-request",
      {
        body: input,
        headers: turnstileToken ? { "X-Turnstile-Token": turnstileToken } : {},
      }
    )
    if (!error) {
      const payload = (data as { data?: BloodRequestCreated }).data
      if (payload?.blood_request_id) return { ok: true, data: payload }
      return {
        ok: false,
        code: "INTERNAL_ERROR",
        message: messageFor(""),
        fieldErrors: {},
      }
    }
    if (error instanceof FunctionsHttpError) {
      const body = (await error.context.json().catch(() => null)) as {
        error?: {
          code?: string
          details?: { field_errors?: Record<string, string[]> }
        }
      } | null
      const code = body?.error?.code ?? "INTERNAL_ERROR"
      const fieldErrors: Record<string, string> = {}
      for (const [path, list] of Object.entries(
        body?.error?.details?.field_errors ?? {}
      )) {
        const first = Array.isArray(list) ? list[0] : undefined
        if (first) fieldErrors[path.split(".")[0]!] ??= first
      }
      return { ok: false, code, message: messageFor(code), fieldErrors }
    }
    return {
      ok: false,
      code: "NETWORK",
      message: messageFor("NETWORK"),
      fieldErrors: {},
    }
  } catch {
    return {
      ok: false,
      code: "NETWORK",
      message: messageFor("NETWORK"),
      fieldErrors: {},
    }
  }
}

export type MyBloodRequest = {
  id: string
  /** Short code people can read out to the helpline. */
  code: string
  patientName: string
  bloodGroup: BloodGroup
  units: number
  urgency: BloodRequestUrgency
  hospitalName: string
  hospitalAddress: string
  status: BloodRequestStatus
  donorsAlerted: number
  createdAt: string
  updatedAt: string
}

/** Requests sent from this account, newest first (app and website). */
export async function getMyBloodRequests(
  userId: string,
  id?: string
): Promise<ApiResult<MyBloodRequest[]>> {
  let query = supabase
    .from("blood_requests")
    .select(
      "id, patient_name, blood_group, units_required, urgency, hospital_name, hospital_address, status, notified_users_count, created_at, updated_at"
    )
    .eq("user_id", userId)
  if (id) query = query.eq("id", id)
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(5)
  if (error) return pgFailure(error)
  return {
    ok: true,
    data: data.map((r) => ({
      id: r.id,
      code: bloodRequestCode(r.id),
      patientName: r.patient_name,
      bloodGroup: r.blood_group,
      units: r.units_required,
      urgency: r.urgency,
      hospitalName: r.hospital_name,
      hospitalAddress: r.hospital_address,
      status: r.status,
      donorsAlerted: r.notified_users_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  }
}

export const bloodRequestCode = (id: string) => id.slice(0, 8).toUpperCase()
