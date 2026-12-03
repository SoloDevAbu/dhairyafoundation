import { getAppEnv, getOptionalEnv } from "./env.ts";

const DEFAULT_LOCAL_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

const ALLOWED_HEADERS =
  "Authorization, Content-Type, X-Client-Info, Apikey, X-Request-Id, Idempotency-Key, X-Turnstile-Token";

const ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";

export function getAllowedOrigins(): string[] {
  const raw = getOptionalEnv("ALLOWED_ORIGINS", "");
  if (raw.length > 0) {
    return raw
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }

  return getAppEnv() === "local" ? DEFAULT_LOCAL_ORIGINS : [];
}

/**
 * Builds CORS headers for a request based on `ALLOWED_ORIGINS`.
 */
export function buildCorsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Allow-Methods": ALLOWED_METHODS,
    "Access-Control-Expose-Headers": "X-Request-Id",
    Vary: "Origin",
  };

  const requestOrigin = req.headers.get("Origin")?.trim();
  if (!requestOrigin) {
    return headers;
  }

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.includes("*")) {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (allowedOrigins.includes(requestOrigin)) {
    headers["Access-Control-Allow-Origin"] = requestOrigin;
  }

  return headers;
}

/**
 * Handles `OPTIONS` CORS preflight requests with HTTP `204`, or returns `null`.
 */
export function handleCorsPreflight(req: Request): Response | null {
  if (req.method !== "OPTIONS") {
    return null;
  }

  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(req),
  });
}
