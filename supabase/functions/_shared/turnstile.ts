import { getRequiredEnv, isTurnstileBypassEnabled } from "./env.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";

const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface VerifyTurnstileOptions {
  fetchFn?: typeof fetch;
}

/**
 * Verifies a Cloudflare Turnstile token from the `X-Turnstile-Token` header.
 * Bypassed ONLY when `APP_ENV=local` and `TURNSTILE_BYPASS=true`.
 */
export async function verifyTurnstileToken(
  req: Request,
  options?: VerifyTurnstileOptions,
): Promise<void> {
  if (isTurnstileBypassEnabled()) {
    return;
  }

  const token = req.headers.get("X-Turnstile-Token")?.trim();
  if (!token) {
    throw new AppError(
      ERROR_CODES.TURNSTILE_FAILED,
      "Turnstile verification token is required.",
      403,
    );
  }

  const secretKey = getRequiredEnv("TURNSTILE_SECRET_KEY");
  const fetchImpl = options?.fetchFn ?? fetch;

  const body = new URLSearchParams({
    secret: secretKey,
    response: token,
  });

  let response: Response;
  try {
    response = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
  } catch (err) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Failed to contact Turnstile verification service.",
      502,
      undefined,
      err,
    );
  }

  if (!response.ok) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Turnstile verification service returned an unexpected status.",
      502,
    );
  }

  const payload = (await response.json()) as {
    success?: boolean;
    "error-codes"?: string[];
  };

  if (!payload.success) {
    throw new AppError(
      ERROR_CODES.TURNSTILE_FAILED,
      "Turnstile anti-bot verification failed.",
      403,
      payload["error-codes"] ? { provider_codes: payload["error-codes"] } : undefined,
    );
  }
}
