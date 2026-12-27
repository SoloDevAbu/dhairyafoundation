import type { SupabaseClient } from "@supabase/supabase-js";
import type { EdgeLogger } from "./logger.ts";
import { DISPLAY_MEDIA_BUCKET } from "./media.ts";

export const DISPLAY_MEDIA_SIGNED_URL_TTL_SECONDS = 300;

/**
 * Mints a short-lived signed URL for an approved display asset inside the
 * private `driver-display-media` bucket. Returns `null` if missing or signing fails.
 */
export async function signDisplayMediaPath(
  serviceClient: SupabaseClient,
  storagePath: string | null | undefined,
  log?: EdgeLogger,
): Promise<string | null> {
  const cleanPath = storagePath?.trim();
  if (!cleanPath) {
    return null;
  }

  const { data, error } = await serviceClient.storage
    .from(DISPLAY_MEDIA_BUCKET)
    .createSignedUrl(cleanPath, DISPLAY_MEDIA_SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    if (log) {
      log.warn("display_media.sign_failed", {
        bucket: DISPLAY_MEDIA_BUCKET,
        error: error?.message ?? "missing_signed_url",
      });
    }
    return null;
  }

  return data.signedUrl;
}
