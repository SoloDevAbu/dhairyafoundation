import { AVATAR_UPLOAD } from "@workspace/shared/constants"

import { avatarStoragePath } from "@/lib/avatar-image"
import { updateMyProfile } from "@/lib/profile/actions"
import { createClient } from "@/lib/supabase/client"

/**
 * Client-side: uploads the cropped photo to the private `avatars` bucket under
 * the user's own folder (`{userId}/{uuid}.{ext}`, enforced by Storage RLS),
 * then saves the path on the profile. `null` removes the photo. Returns an
 * error message, or `null` on success.
 */
export async function saveAvatar(
  userId: string,
  blob: Blob | null
): Promise<string | null> {
  if (!blob) {
    const result = await updateMyProfile({ avatar_url: null })
    return "error" in result ? result.error : null
  }
  if (blob.size > AVATAR_UPLOAD.MAX_BYTES) {
    return "This photo is too large. Please choose a smaller one."
  }

  const path = avatarStoragePath(userId, blob)
  const { error } = await createClient()
    .storage.from(AVATAR_UPLOAD.BUCKET)
    .upload(path, blob, { contentType: blob.type, upsert: false })
  if (error) return "We could not upload your photo. Please try again."

  const result = await updateMyProfile({ avatar_url: path })
  return "error" in result ? result.error : null
}
