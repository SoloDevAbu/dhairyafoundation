"use server"

import { revalidatePath } from "next/cache"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError, type RpcErrorLike } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { createClient } from "@/lib/supabase/server"

import { VOLUNTEER_NOTES_MAX, type VolunteerDecision } from "./volunteers-meta"

export type VolunteerActionResult = { ok: true } | { error: string }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

const validNotes = (notes: unknown): notes is string =>
  typeof notes === "string" && notes.trim().length <= VOLUNTEER_NOTES_MAX

function finish(error: RpcErrorLike | null): VolunteerActionResult {
  if (error)
    return {
      error: getErrorMessage(parseRpcError(error)?.code ?? "INTERNAL_ERROR"),
    }
  // The layout too: the sidebar shows how many are pending.
  revalidatePath("/admin", "layout")
  return { ok: true }
}

/** Approve or reject a pending application. It cannot be undone. */
export async function reviewVolunteer(
  id: string,
  decision: VolunteerDecision,
  notes: string
): Promise<VolunteerActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (
    !UUID.test(id) ||
    !["approved", "rejected"].includes(decision) ||
    !validNotes(notes)
  )
    return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_review_volunteer_application", {
    p_id: id,
    p_status: decision,
    p_notes: notes.trim(),
  })
  return finish(error)
}

/** Save the coordinator's notes, at any status. */
export async function saveVolunteerNotes(
  id: string,
  notes: string
): Promise<VolunteerActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!UUID.test(id) || !validNotes(notes))
    return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_update_volunteer_notes", {
    p_id: id,
    p_notes: notes.trim(),
  })
  return finish(error)
}
