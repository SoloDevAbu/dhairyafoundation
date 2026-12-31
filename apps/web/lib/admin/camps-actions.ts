"use server"

import { revalidatePath } from "next/cache"
import {
  campFormSchema,
  campSchema,
  type CampFormInput,
} from "@workspace/shared/schemas"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError, type RpcErrorLike } from "@/lib/api/rpc-error"
import { requireAdmin } from "@/lib/auth/require-admin"
import { toCampInput } from "@/lib/camps"
import { createClient } from "@/lib/supabase/server"

export type CampActionResult = { ok: true } | { error: string }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Maps the RPC result, and updates the admin list and the website. */
function finish(error: RpcErrorLike | null): CampActionResult {
  if (error) {
    const code = parseRpcError(error)?.code ?? "INTERNAL_ERROR"
    return {
      error:
        code === "NOT_FOUND"
          ? "This camp no longer exists. Refresh the page."
          : getErrorMessage(code),
    }
  }
  revalidatePath("/admin/camps")
  revalidatePath("/camps")
  revalidatePath("/")
  return { ok: true }
}

/** Add a camp, or replace every field of the one with this `id`. */
export async function saveCamp(
  values: CampFormInput,
  id?: string
): Promise<CampActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }

  const form = campFormSchema.safeParse(values)
  if (!form.success)
    return {
      error:
        form.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  const camp = campSchema.safeParse(toCampInput(form.data))
  if (!camp.success || (id !== undefined && !UUID.test(id)))
    return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = id
    ? await supabase.rpc("admin_update_camp", { p_id: id, p_data: camp.data })
    : await supabase.rpc("admin_create_camp", { p_data: camp.data })
  return finish(error)
}

/** Show or hide a camp on the website. Hiding also removes "featured". */
export async function setCampPublished(
  id: string,
  published: boolean
): Promise<CampActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!UUID.test(id) || typeof published !== "boolean")
    return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_set_camp_publication", {
    p_id: id,
    p_published: published,
  })
  return finish(error)
}

/** Delete a camp for good. */
export async function deleteCamp(id: string): Promise<CampActionResult> {
  const check = await requireAdmin()
  if (!check.ok) return { error: getErrorMessage("FORBIDDEN") }
  if (!UUID.test(id)) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_delete_camp", { p_id: id })
  return finish(error)
}
