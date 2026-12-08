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
