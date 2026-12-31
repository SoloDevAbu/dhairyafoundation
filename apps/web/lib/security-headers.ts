/**
 * Security headers for every page (set in `next.config.ts`).
 *
 * The public pages are prerendered, so scripts cannot carry a per-request
 * nonce and inline scripts stay allowed. The policy still limits where code is
 * loaded from, where data can be sent, and who can put the site in a frame.
 * Adding an outside service means adding its origin here.
 */
export function contentSecurityPolicy({
  supabaseUrl,
  isDev,
}: {
  supabaseUrl: string
  /** `next dev` needs eval and a websocket for live reload. */
  isDev: boolean
}) {
  const supabase = new URL(supabaseUrl).origin
  // Realtime uses a websocket on the same host.
  const realtime = supabase.replace(/^http/, "ws")
  const razorpay = "https://*.razorpay.com"
  const turnstile = "https://challenges.cloudflare.com"

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(isDev ? ["'unsafe-eval'"] : []),
      razorpay,
      turnstile,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      supabase,
      razorpay,
      "https://images.unsplash.com",
    ],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      supabase,
      realtime,
      razorpay,
      ...(isDev ? ["ws:"] : []),
    ],
    "frame-src": [razorpay, turnstile],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  }
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ")
}

export function securityHeaders(options: {
  supabaseUrl: string
  isDev: boolean
}) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // Older browsers that do not know `frame-ancestors`.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    // Browsers ignore this on http, so localhost is not affected.
    ...(options.isDev
      ? []
      : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
  ]
}
