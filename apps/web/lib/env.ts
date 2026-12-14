/**
 * Public (browser-safe) environment values for the web app.
 *
 * Each variable is read with a literal `process.env.NEXT_PUBLIC_*` access so
 * Next.js can inline it into the client bundle. Only public values live here:
 * never add the service-role key or any other secret (see
 * `web-specs/decisions/W-001-web-supabase-integration.md`).
 */

export interface PublicEnv {
  supabaseUrl: string
  supabaseAnonKey: string
  turnstileSiteKey: string
}

/** Cloudflare's documented test site key: the widget always passes. */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA"

function required(name: string, value: string | undefined): string {
  const trimmed = value?.trim()
  if (!trimmed) {
    throw new Error(`Missing ${name}. Add it to apps/web/.env.`)
  }
  return trimmed
}

/**
 * Reads and validates the public environment. Throws a clear error naming the
 * missing variable (values are never printed).
 */
export function readPublicEnv(): PublicEnv {
  return {
    supabaseUrl: required(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL
    ),
    supabaseAnonKey: required(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
    turnstileSiteKey:
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
      TURNSTILE_TEST_SITE_KEY,
  }
}

let cached: PublicEnv | undefined

/** Cached public environment. Call inside functions, not at module load. */
export function getPublicEnv(): PublicEnv {
  cached ??= readPublicEnv()
  return cached
}
