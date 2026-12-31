import "server-only"

import { AVATAR_UPLOAD } from "@workspace/shared"

import { createClient } from "@/lib/supabase/server"

/** Signed URLs for private avatars last one hour. */
const AVATAR_URL_SECONDS = 60 * 60

/**
 * Turns `profiles.avatar_url` into something an `<img>` can show. The
 * `avatars` bucket is private, so storage paths become short-lived signed
 * URLs; full `https://` URLs (e.g. from an OAuth provider) pass through.
 */
export async function resolveAvatarUrl(
  avatarUrl: string | null
): Promise<string | null> {
  if (!avatarUrl) return null
  if (avatarUrl.startsWith("https://")) return avatarUrl

  const supabase = await createClient()
  const { data } = await supabase.storage
    .from(AVATAR_UPLOAD.BUCKET)
    .createSignedUrl(avatarUrl, AVATAR_URL_SECONDS)
  return data?.signedUrl ?? null
}
