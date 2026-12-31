"use server"

import { revalidatePath } from "next/cache"
import { profileUpdateSchema, type ProfileUpdateInput } from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { createClient } from "@/lib/supabase/server"

export type ProfileActionResult = { ok: true } | { error: string }

/**
 * Updates the signed-in user's own safe profile columns (`full_name`,
 * `avatar_url`, `blood_alert_opt_in`). RLS limits the update to the user's
 * own active row; protected columns are rejected by the schema.
 */
export async function updateMyProfile(
  input: ProfileUpdateInput
): Promise<ProfileActionResult> {
  const parsed = profileUpdateSchema.safeParse(input)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ?? getErrorMessage("VALIDATION_ERROR"),
    }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: getErrorMessage("AUTH_REQUIRED") }

  // Avatars may only point at the user's own folder in the `avatars` bucket.
  const avatar = parsed.data.avatar_url
  if (
    typeof avatar === "string" &&
    !avatar.startsWith("https://") &&
    !avatar.startsWith(`${user.id}/`)
  ) {
    return { error: getErrorMessage("FORBIDDEN") }
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", user.id)
    .select("id")
  if (error) return { error: getErrorMessage("INTERNAL_ERROR") }
  // RLS hides the row from inactive accounts: nothing was updated.
  if (!data?.length) return { error: getErrorMessage("ACCOUNT_SUSPENDED") }

  revalidatePath("/profile")
  return { ok: true }
}

/**
 * Turns the signed-in donor's own availability on or off
 * (`blood_donors.is_available`). RLS limits the update to the user's own
 * row; unavailable donors get no emergency alerts.
 */
export async function setMyDonorAvailability(
  available: boolean
): Promise<ProfileActionResult> {
  if (typeof available !== "boolean") {
    return { error: getErrorMessage("VALIDATION_ERROR") }
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: getErrorMessage("AUTH_REQUIRED") }

  const { data, error } = await supabase
    .from("blood_donors")
    .update({ is_available: available })
    .eq("user_id", user.id)
    .select("id")
  if (error) return { error: getErrorMessage("INTERNAL_ERROR") }
  if (!data?.length) return { error: getErrorMessage("NOT_FOUND") }

  revalidatePath("/profile")
  return { ok: true }
}
