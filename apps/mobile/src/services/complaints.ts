import type {
  ComplaintCategory,
  ComplaintStatus,
} from "@workspace/shared/constants"
import type { SubmitComplaintInput } from "@workspace/shared/schemas"

import { type ApiResult, callRpc, pgFailure } from "@/services/api"
import { supabase } from "@/services/supabase"

export type Complaint = {
  id: string
  category: ComplaintCategory
  description: string
  status: ComplaintStatus
  /** The NGO's answer, once there is one. */
  answer: string | null
  createdAt: string
}

/** Same complaint record the admin panel works on. */
export const submitComplaint = (input: SubmitComplaintInput) =>
  callRpc<unknown>("submit_complaint", {
    p_booking_id: input.booking_id ?? null,
    p_category: input.category,
    p_description: input.description,
  })

/** The signed-in user's own complaints, newest first. */
export async function getMyComplaints(
  userId: string
): Promise<ApiResult<Complaint[]>> {
  const { data, error } = await supabase
    .from("complaints")
    .select("id, category, description, status, resolution_notes, created_at")
    .eq("reporter_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20)
  if (error) return pgFailure(error)
  return {
    ok: true,
    data: data.map((c) => ({
      id: c.id,
      category: c.category as ComplaintCategory,
      description: c.description,
      status: c.status,
      answer: c.resolution_notes,
      createdAt: c.created_at,
    })),
  }
}
