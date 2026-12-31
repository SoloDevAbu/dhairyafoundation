import AsyncStorage from "@react-native-async-storage/async-storage"
import type { BloodGroup } from "@workspace/shared/constants"

import {
  type DonorAlert,
  type DonorAnswer,
  readAlertText,
} from "@/features/blood/donor-alert"
import { type ApiResult, callRpc, pgFailure } from "@/services/api"
import { supabase } from "@/services/supabase"

/** Emergency alerts are for the next hours, so older ones are not shown. */
const SHOW_FOR_MS = 3 * 24 * 60 * 60 * 1000

const answersKey = (userId: string) => `dhairya.donor-answers.${userId}`

/**
 * The backend has no way to read a donor's own answer back, so the phone
 * remembers it. Saying yes twice is safe: the server keeps one answer.
 */
async function readAnswers(
  userId: string
): Promise<Record<string, DonorAnswer>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(answersKey(userId))) ?? "{}")
  } catch {
    return {}
  }
}

async function saveAnswer(
  userId: string,
  requestId: string,
  answer: DonorAnswer
) {
  const answers = { ...(await readAnswers(userId)), [requestId]: answer }
  // Only the latest answers matter: alerts disappear after three days.
  const latest = Object.fromEntries(Object.entries(answers).slice(-30))
  await AsyncStorage.setItem(answersKey(userId), JSON.stringify(latest)).catch(
    () => undefined
  )
}

/** Alerts for blood this donor can give, newest first, one per request. */
export async function getDonorAlerts(
  userId: string,
  requestId?: string
): Promise<ApiResult<DonorAlert[]>> {
  let query = supabase
    .from("notifications")
    .select("body, data, created_at")
    .eq("user_id", userId)
    .eq("type", "blood_request_emergency")
    // Other app users get the alert too, but only matching donors can answer.
    .eq("data->>is_matching_donor", "true")
    .gte("created_at", new Date(Date.now() - SHOW_FOR_MS).toISOString())
  if (requestId) query = query.eq("data->>blood_request_id", requestId)
  const [{ data, error }, answers] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(30),
    readAnswers(userId),
  ])
  if (error) return pgFailure(error)

  const alerts = new Map<string, DonorAlert>()
  for (const row of data) {
    const info = row.data as { blood_request_id?: string; blood_group?: string }
    const id = info.blood_request_id
    // A resent alert is a second row for the same request.
    if (!id || alerts.has(id)) continue
    alerts.set(id, {
      requestId: id,
      bloodGroup: info.blood_group as BloodGroup,
      text: row.body,
      details: readAlertText(row.body),
      sentAt: row.created_at,
      answer: answers[id] ?? null,
    })
  }
  return { ok: true, data: [...alerts.values()] }
}

const YES_ERRORS: Record<string, string> = {
  FORBIDDEN:
    "Only verified and available donors of this blood group, with 90 days since their last donation, can say yes. Please call the helpline.",
  INVALID_STATE_TRANSITION:
    "This request is closed now. Thank you for being ready to help.",
}

/** "Yes": the NGO team, and the person who asked, see the donor's name. */
export async function sayYes(
  userId: string,
  requestId: string
): Promise<ApiResult<null>> {
  const result = await callRpc("respond_to_blood_request", {
    p_request_id: requestId,
  })
  if (!result.ok)
    return { ...result, message: YES_ERRORS[result.code] ?? result.message }
  await saveAnswer(userId, requestId, "yes")
  return { ok: true, data: null }
}

/** "No", or taking back a yes: removes the name from the request. */
export async function sayNo(
  userId: string,
  requestId: string
): Promise<ApiResult<null>> {
  const result = await callRpc("withdraw_blood_donor_response", {
    p_request_id: requestId,
  })
  if (!result.ok) return result
  await saveAnswer(userId, requestId, "no")
  return { ok: true, data: null }
}
