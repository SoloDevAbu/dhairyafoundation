import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { getRequiredEnv } from "./env.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";

const CLIENT_AUTH_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
};

/**
 * Creates a privileged Supabase client using `SUPABASE_SERVICE_ROLE_KEY`.
 */
export function createServiceClient(): SupabaseClient {
  const url = getRequiredEnv("SUPABASE_URL");
  const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");

  return createClient(url, serviceRoleKey, CLIENT_AUTH_OPTIONS);
}

/**
 * Creates a caller-scoped Supabase client forwarding the `Authorization` header.
 */
export function createUserClient(req: Request): SupabaseClient {
  const url = getRequiredEnv("SUPABASE_URL");
  const anonKey = getRequiredEnv("SUPABASE_ANON_KEY");
  const authHeader = req.headers.get("Authorization");

  return createClient(url, anonKey, {
    ...CLIENT_AUTH_OPTIONS,
    global: authHeader
      ? {
          headers: {
            Authorization: authHeader,
          },
        }
      : undefined,
  });
}

/**
 * Validates the caller's Bearer JWT via `supabase.auth.getUser()` and returns
 * the authenticated user plus a caller-scoped Supabase client.
 */
export async function requireAuthenticatedUser(
  req: Request,
): Promise<{ user: User; client: SupabaseClient }> {
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(
      ERROR_CODES.AUTH_REQUIRED,
      "Missing or invalid Authorization header.",
      401,
    );
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new AppError(
      ERROR_CODES.AUTH_REQUIRED,
      "Missing authentication token.",
      401,
    );
  }

  const client = createUserClient(req);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    throw new AppError(
      ERROR_CODES.AUTH_REQUIRED,
      "Invalid or expired authentication token.",
      401,
      undefined,
      error ?? undefined,
    );
  }

  return { user: data.user, client };
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  let diff = bytesA.length ^ bytesB.length;
  const maxLen = Math.max(bytesA.length, bytesB.length);
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bytesA.length ? bytesA[i]! : 0;
    const byteB = i < bytesB.length ? bytesB[i]! : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Verifies that the Bearer token is a genuine `service_role` credential for this
 * Supabase project: first via constant-time match against `SUPABASE_SERVICE_ROLE_KEY`,
 * and (if hosted runtime injects a different key format such as `sb_secret_*` vs JWT)
 * via executing the `service_role`-only `public.backend_health_check()` RPC.
 */
export async function verifyServiceRoleBearer(
  bearerToken: string,
): Promise<boolean> {
  const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (constantTimeEqualStrings(bearerToken, serviceRoleKey)) {
    return true;
  }

  const supabaseUrl = getRequiredEnv("SUPABASE_URL");
  const anonKey = getRequiredEnv("SUPABASE_ANON_KEY");
  const apiKeyHeader = bearerToken.startsWith("sb_") ? bearerToken : anonKey;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/backend_health_check`, {
      method: "POST",
      headers: {
        apikey: apiKeyHeader,
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    await res.body?.cancel();
    return res.status === 200;
  } catch {
    return false;
  }
}

/**
 * Extracts and verifies a `service_role` Bearer token from an Edge request,
 * throwing `401 AUTH_REQUIRED` or `403 FORBIDDEN` on failure.
 */
export async function requireServiceRoleAuth(req: Request): Promise<void> {
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(
      ERROR_CODES.AUTH_REQUIRED,
      "Missing or invalid Authorization header.",
      401,
    );
  }

  const bearerToken = authHeader.slice("Bearer ".length).trim();
  if (!bearerToken) {
    throw new AppError(
      ERROR_CODES.AUTH_REQUIRED,
      "Missing authentication token.",
      401,
    );
  }

  const isAuthorized = await verifyServiceRoleBearer(bearerToken);
  if (!isAuthorized) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Internal service_role authorization is required.",
      403,
    );
  }
}
