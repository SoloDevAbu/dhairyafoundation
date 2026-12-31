import { AVATAR_UPLOAD } from "@workspace/shared/constants"
import {
  type ProfileUpdateInput,
  profileUpdateSchema,
} from "@workspace/shared/schemas"

import { type ApiResult, pgFailure } from "@/services/api"
import { supabase } from "@/services/supabase"

/** Signed links to private profile photos last one hour (same as the website). */
const AVATAR_URL_SECONDS = 60 * 60

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

const invalid = (message: string) =>
  ({ ok: false, code: "VALIDATION_ERROR", message }) as const

/** The profile columns a user may change; the database protects the rest. */
export type SavedProfile = {
  full_name: string
  avatar_url: string | null
  blood_alert_opt_in: boolean
}

/** Saves the signed-in user's own name, photo path or blood alert choice. */
export async function updateMyProfile(
  userId: string,
  input: ProfileUpdateInput
): Promise<ApiResult<SavedProfile>> {
  const parsed = profileUpdateSchema.safeParse(input)
  if (!parsed.success) {
    return invalid(
      parsed.error.issues[0]?.message ?? "Please check the details."
    )
  }
  const { data, error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", userId)
    .select("full_name, avatar_url, blood_alert_opt_in")
    .maybeSingle()
  if (error) return pgFailure(error)
  // The row is hidden from inactive accounts, so nothing was saved.
  if (!data) {
    return {
      ok: false,
      code: "ACCOUNT_SUSPENDED",
      message: "Your account is not active. Please call the helpline.",
    }
  }
  return { ok: true, data }
}

/** Uploads a photo to the user's own private folder; returns its path. */
export async function uploadAvatar(
  userId: string,
  photo: { uri: string; mimeType: string }
): Promise<ApiResult<string>> {
  const ext = EXT[photo.mimeType]
  if (!ext) return invalid("Please choose a JPG, PNG or WebP photo.")

  let bytes: ArrayBuffer
  try {
    bytes = await (await fetch(photo.uri)).arrayBuffer()
  } catch {
    return invalid("Couldn't open the photo. Please choose it again.")
  }
  if (bytes.byteLength === 0) return invalid("This photo is empty.")
  if (bytes.byteLength > AVATAR_UPLOAD.MAX_BYTES) {
    return invalid(
      "This photo is over 2 MB. Crop it closer, or choose a smaller one."
    )
  }

  const path = `${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage
    .from(AVATAR_UPLOAD.BUCKET)
    .upload(path, bytes, { contentType: photo.mimeType })
  if (error) {
    return {
      ok: false,
      code: "UPLOAD_FAILED",
      message: "We couldn't upload your photo. Please try again.",
    }
  }
  return { ok: true, data: path }
}

/** A link the app can show: photos in our storage need a short-lived one. */
export async function avatarUrl(saved: string): Promise<ApiResult<string>> {
  if (/^https?:\/\//.test(saved)) return { ok: true, data: saved }
  const { data, error } = await supabase.storage
    .from(AVATAR_UPLOAD.BUCKET)
    .createSignedUrl(saved, AVATAR_URL_SECONDS)
  if (error) {
    return { ok: false, code: "NOT_FOUND", message: "Photo not available." }
  }
  return { ok: true, data: data.signedUrl }
}
