import { getRequiredEnv, isFcmMockModeEnabled } from "./env.ts";

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

export interface FcmNotificationPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface FcmDispatchResult {
  status: "sent" | "partial" | "failed" | "skipped";
  sentCount: number;
  failedCount: number;
  invalidTokens: string[];
  error: string | null;
}

export interface FcmClientOptions {
  fetchFn?: typeof fetch;
}

interface CachedAccessToken {
  clientEmail: string;
  token: string;
  expiresAtMs: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlEncodeJson(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return base64UrlEncodeBytes(bytes);
}

function decodePemPrivateKey(pem: string): ArrayBuffer {
  const normalized = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  if (!normalized) {
    throw new Error("FCM_PRIVATE_KEY is empty or invalid.");
  }

  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function createGoogleServiceAccountJwt(
  clientEmail: string,
  privateKeyPem: string,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncodeJson({ alg: "RS256", typ: "JWT" });
  const claimsB64 = base64UrlEncodeJson({
    iss: clientEmail,
    scope: FCM_SCOPE,
    aud: GOOGLE_OAUTH_TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  });

  const signingInput = `${headerB64}.${claimsB64}`;
  const pkcs8Bytes = decodePemPrivateKey(privateKeyPem);
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8Bytes,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );
  const sigB64 = base64UrlEncodeBytes(new Uint8Array(signature));
  return `${signingInput}.${sigB64}`;
}

async function getFcmAccessToken(
  clientEmail: string,
  privateKeyPem: string,
  fetchFn: typeof fetch,
  bypassCache: boolean,
): Promise<string> {
  const nowMs = Date.now();
  if (
    !bypassCache &&
    cachedAccessToken &&
    cachedAccessToken.clientEmail === clientEmail &&
    cachedAccessToken.expiresAtMs > nowMs + 60_000
  ) {
    return cachedAccessToken.token;
  }

  const assertion = await createGoogleServiceAccountJwt(
    clientEmail,
    privateKeyPem,
  );
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetchFn(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`FCM OAuth2 token exchange failed with status ${res.status}.`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!json.access_token) {
    throw new Error("FCM OAuth2 token response missing access_token.");
  }

  const expiresInSec = typeof json.expires_in === "number" ? json.expires_in : 3600;
  if (!bypassCache) {
    cachedAccessToken = {
      clientEmail,
      token: json.access_token,
      expiresAtMs: nowMs + expiresInSec * 1000,
    };
  }

  return json.access_token;
}

function serializeFcmData(
  data?: Record<string, unknown>,
): Record<string, string> | undefined {
  if (!data) {
    return undefined;
  }
  const entries = Object.entries(data);
  if (entries.length === 0) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (value === undefined || value === null) {
      continue;
    }
    result[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

interface FcmErrorPayload {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: Array<{
      errorCode?: string;
    }>;
  };
}

function classifyFcmError(
  httpStatus: number,
  bodyText: string,
): { isInvalidToken: boolean; reason: string } {
  let parsed: FcmErrorPayload | null = null;
  try {
    parsed = JSON.parse(bodyText) as FcmErrorPayload;
  } catch {
    // Non-JSON error response
  }

  const errorStatus = parsed?.error?.status ?? "";
  const errorMessage = parsed?.error?.message ?? "";
  const detailCodes = Array.isArray(parsed?.error?.details)
    ? parsed.error.details
        .map((d) => d?.errorCode)
        .filter((c): c is string => typeof c === "string")
    : [];

  const isInvalidToken =
    httpStatus === 404 ||
    detailCodes.includes("UNREGISTERED") ||
    detailCodes.includes("INVALID_ARGUMENT") ||
    errorStatus === "NOT_FOUND" ||
    errorStatus === "INVALID_ARGUMENT" ||
    errorMessage.includes("UNREGISTERED") ||
    errorMessage.toLowerCase().includes("not a valid fcm registration token");

  const reason =
    detailCodes[0] ||
    errorStatus ||
    errorMessage ||
    `HTTP_${httpStatus}`;

  return { isInvalidToken, reason };
}

/**
 * Dispatches an FCM HTTP v1 push notification to one or more device tokens.
 * In `APP_ENV=local` with `FCM_MOCK_MODE=true`, executes deterministically:
 * - `invalid_mock_*` tokens are returned in `invalidTokens` for auto-deactivation.
 * - `fail_mock_*` tokens simulate a transient FCM error.
 */
export async function sendFcmToTokens(
  tokens: string[],
  payload: FcmNotificationPayload,
  options?: FcmClientOptions,
): Promise<FcmDispatchResult> {
  const uniqueTokens = Array.from(
    new Set(tokens.map((t) => t.trim()).filter((t) => t.length > 0)),
  );

  if (uniqueTokens.length === 0) {
    return {
      status: "skipped",
      sentCount: 0,
      failedCount: 0,
      invalidTokens: [],
      error: null,
    };
  }

  if (isFcmMockModeEnabled()) {
    let sentCount = 0;
    let failedCount = 0;
    const invalidTokens: string[] = [];
    const errors: string[] = [];

    for (const token of uniqueTokens) {
      if (token.startsWith("invalid_mock_")) {
        failedCount += 1;
        invalidTokens.push(token);
        errors.push("UNREGISTERED (mock)");
      } else if (token.startsWith("fail_mock_")) {
        failedCount += 1;
        errors.push("FCM transient failure (mock)");
      } else {
        sentCount += 1;
      }
    }

    const status =
      sentCount > 0 && failedCount === 0
        ? "sent"
        : sentCount > 0
          ? "partial"
          : "failed";

    return {
      status,
      sentCount,
      failedCount,
      invalidTokens,
      error: errors.length > 0 ? Array.from(new Set(errors)).join("; ") : null,
    };
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  let projectId: string;
  let accessToken: string;

  try {
    projectId = getRequiredEnv("FCM_PROJECT_ID");
    const clientEmail = getRequiredEnv("FCM_CLIENT_EMAIL");
    const privateKey = getRequiredEnv("FCM_PRIVATE_KEY");
    accessToken = await getFcmAccessToken(
      clientEmail,
      privateKey,
      fetchImpl,
      Boolean(options?.fetchFn),
    );
  } catch (err) {
    return {
      status: "failed",
      sentCount: 0,
      failedCount: uniqueTokens.length,
      invalidTokens: [],
      error: err instanceof Error ? err.message : "FCM configuration or auth error.",
    };
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  const stringData = serializeFcmData(payload.data);

  let sentCount = 0;
  let failedCount = 0;
  const invalidTokens: string[] = [];
  const errors: string[] = [];

  for (const token of uniqueTokens) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            notification: {
              title: payload.title,
              body: payload.body,
            },
            ...(stringData ? { data: stringData } : {}),
          },
        }),
      });

      if (response.ok) {
        await response.body?.cancel();
        sentCount += 1;
        continue;
      }

      const errText = await response.text();
      const classified = classifyFcmError(response.status, errText);
      failedCount += 1;
      if (classified.isInvalidToken) {
        invalidTokens.push(token);
      }
      errors.push(classified.reason);
    } catch (err) {
      failedCount += 1;
      errors.push(err instanceof Error ? err.message : "FCM network error");
    }
  }

  const status =
    sentCount > 0 && failedCount === 0
      ? "sent"
      : sentCount > 0
        ? "partial"
        : "failed";

  return {
    status,
    sentCount,
    failedCount,
    invalidTokens,
    error: errors.length > 0 ? Array.from(new Set(errors)).join("; ") : null,
  };
}
