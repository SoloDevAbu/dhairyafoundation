import {
  getOptionalEnv,
  getRequiredEnv,
  isRazorpayDemoModeEnabled,
  isRazorpayMockModeEnabled,
} from "./env.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayPaymentEntity {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  error_description?: string | null;
  error_reason?: string | null;
}

export interface CreateRazorpayOrderParams {
  amountPaise: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

export interface RazorpayClientOptions {
  fetchFn?: typeof fetch;
}

export interface FetchRazorpayOrderOptions extends RazorpayClientOptions {
  mockStatus?: "captured" | "failed" | "created";
  expectedAmountPaise?: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Constant-time byte comparison to avoid timing side channels.
 */
function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < a.length ? a[i]! : 0;
    const byteB = i < b.length ? b[i]! : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Verifies a Razorpay webhook `X-Razorpay-Signature` header against the raw
 * request body using Web Crypto HMAC-SHA256 and constant-time comparison.
 */
export async function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
): Promise<boolean> {
  const normalizedSig = signatureHeader?.trim().toLowerCase() ?? "";
  if (!normalizedSig || !webhookSecret || !/^[0-9a-f]{64}$/.test(normalizedSig)) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(rawBody),
  );
  const expectedHex = bytesToHex(new Uint8Array(signatureBuffer));

  return constantTimeEqualBytes(
    encoder.encode(expectedHex),
    encoder.encode(normalizedSig),
  );
}

/**
 * Returns the public Razorpay Key ID safe to pass to web/mobile checkout SDKs.
 */
export function getRazorpayPublicKeyId(): string {
  if (isRazorpayMockModeEnabled() || isRazorpayDemoModeEnabled()) {
    return getOptionalEnv("RAZORPAY_KEY_ID", "rzp_test_demo");
  }
  return getRequiredEnv("RAZORPAY_KEY_ID");
}

function isSimulatedRazorpayOrderAllowed(): boolean {
  return isRazorpayMockModeEnabled() || isRazorpayDemoModeEnabled();
}

function buildRazorpayBasicAuthHeader(): string {
  const keyId = getRequiredEnv("RAZORPAY_KEY_ID");
  const keySecret = getRequiredEnv("RAZORPAY_KEY_SECRET");
  return `Basic ${btoa(`${keyId}:${keySecret}`)}`;
}

/**
 * Creates a Razorpay Order via Orders REST API (or deterministic simulated order in
 * `APP_ENV=local` mock mode or `APP_ENV=staging` temporary demo mode).
 */
export async function createRazorpayOrder(
  params: CreateRazorpayOrderParams,
  options?: RazorpayClientOptions,
): Promise<RazorpayOrder> {
  if (isSimulatedRazorpayOrderAllowed()) {
    return {
      id: `order_mock_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
      amount: params.amountPaise,
      currency: params.currency,
      status: "created",
      receipt: params.receipt,
      notes: params.notes,
    };
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  const authHeader = buildRazorpayBasicAuthHeader();

  let response: Response;
  try {
    response = await fetchImpl(`${RAZORPAY_API_BASE}/orders`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: params.currency,
        receipt: params.receipt,
        notes: params.notes,
      }),
    });
  } catch (err) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Failed to contact Razorpay Orders API.",
      502,
      undefined,
      err,
    );
  }

  if (!response.ok) {
    let providerMessage = `Razorpay order creation failed with status ${response.status}.`;
    try {
      const errBody = (await response.json()) as {
        error?: { description?: string; code?: string };
      };
      if (errBody?.error?.description) {
        providerMessage = `Razorpay error: ${errBody.error.description}`;
      }
    } catch {
      // Ignore non-JSON error body
    }

    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      providerMessage,
      502,
    );
  }

  const order = (await response.json()) as RazorpayOrder;
  if (!order?.id) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Razorpay returned an invalid order response.",
      502,
    );
  }

  return order;
}

/**
 * Fetches Razorpay order state and associated payments for server-side reconciliation.
 */
export async function fetchRazorpayOrderWithPayments(
  orderId: string,
  options?: FetchRazorpayOrderOptions,
): Promise<{ order: RazorpayOrder; payments: RazorpayPaymentEntity[] }> {
  if (isSimulatedRazorpayOrderAllowed() && orderId.startsWith("order_mock_")) {
    const amount = options?.expectedAmountPaise ?? 0;
    const mockStatus = options?.mockStatus ?? "created";

    if (mockStatus === "captured") {
      const paymentId = `pay_mock_${
        crypto.randomUUID().replace(/-/g, "").slice(0, 14)
      }`;
      return {
        order: {
          id: orderId,
          amount,
          currency: "INR",
          status: "paid",
          receipt: `mock_${orderId}`,
        },
        payments: [
          {
            id: paymentId,
            order_id: orderId,
            amount,
            currency: "INR",
            status: "captured",
          },
        ],
      };
    }

    if (mockStatus === "failed") {
      const paymentId = `pay_mock_${
        crypto.randomUUID().replace(/-/g, "").slice(0, 14)
      }`;
      return {
        order: {
          id: orderId,
          amount,
          currency: "INR",
          status: "attempted",
          receipt: `mock_${orderId}`,
        },
        payments: [
          {
            id: paymentId,
            order_id: orderId,
            amount,
            currency: "INR",
            status: "failed",
            error_description: "Simulated mock payment failure",
          },
        ],
      };
    }

    return {
      order: {
        id: orderId,
        amount,
        currency: "INR",
        status: "created",
        receipt: `mock_${orderId}`,
      },
      payments: [],
    };
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  const authHeader = buildRazorpayBasicAuthHeader();
  const encodedOrderId = encodeURIComponent(orderId);

  let orderRes: Response;
  let paymentsRes: Response;
  try {
    [orderRes, paymentsRes] = await Promise.all([
      fetchImpl(`${RAZORPAY_API_BASE}/orders/${encodedOrderId}`, {
        method: "GET",
        headers: { Authorization: authHeader },
      }),
      fetchImpl(`${RAZORPAY_API_BASE}/orders/${encodedOrderId}/payments`, {
        method: "GET",
        headers: { Authorization: authHeader },
      }),
    ]);
  } catch (err) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Failed to contact Razorpay API during order reconciliation.",
      502,
      undefined,
      err,
    );
  }

  if (!orderRes.ok || !paymentsRes.ok) {
    throw new AppError(
      ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
      "Razorpay reconciliation API returned an unexpected status.",
      502,
    );
  }

  const order = (await orderRes.json()) as RazorpayOrder;
  const paymentsPayload = (await paymentsRes.json()) as {
    items?: RazorpayPaymentEntity[];
  };

  return {
    order,
    payments: Array.isArray(paymentsPayload?.items) ? paymentsPayload.items : [],
  };
}
