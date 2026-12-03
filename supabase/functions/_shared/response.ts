import { z } from "zod";
import { buildCorsHeaders } from "./cors.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";

export interface PaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

const VALID_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/;

/**
 * Extracts a safe incoming `X-Request-Id` header or generates a new UUID v4.
 */
export function getOrCreateRequestId(req: Request): string {
  const incoming = req.headers.get("X-Request-Id")?.trim();
  if (incoming && VALID_REQUEST_ID_PATTERN.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

/**
 * Builds a canonical success JSON response (`docs/api-contracts.md` §2.1).
 */
export function jsonSuccess<T>(
  req: Request,
  data: T,
  options?: {
    status?: number;
    requestId?: string;
    pagination?: PaginationMeta;
  },
): Response {
  const requestId = options?.requestId ?? getOrCreateRequestId(req);
  const status = options?.status ?? 200;

  const meta: Record<string, unknown> = {
    request_id: requestId,
    timestamp: new Date().toISOString(),
  };

  if (options?.pagination) {
    meta.pagination = options.pagination;
  }

  return new Response(
    JSON.stringify({
      ok: true,
      data,
      meta,
    }),
    {
      status,
      headers: {
        ...buildCorsHeaders(req),
        "Content-Type": "application/json; charset=utf-8",
        "X-Request-Id": requestId,
      },
    },
  );
}

export function zodErrorToAppError(err: z.ZodError): AppError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    const existing = fieldErrors[key] ?? [];
    existing.push(issue.message);
    fieldErrors[key] = existing;
  }

  return new AppError(
    ERROR_CODES.VALIDATION_ERROR,
    "Request validation failed.",
    400,
    { field_errors: fieldErrors },
    err,
  );
}

function normalizeToAppError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }
  if (err instanceof z.ZodError) {
    return zodErrorToAppError(err);
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
  ) {
    return parsePgError(err);
  }
  return new AppError(
    ERROR_CODES.INTERNAL_ERROR,
    "An unexpected internal error occurred.",
    500,
    undefined,
    err,
  );
}

/**
 * Builds a canonical error JSON response (`docs/api-contracts.md` §2.2).
 */
export function jsonError(
  req: Request,
  err: unknown,
  requestId?: string,
): Response {
  const resolvedRequestId = requestId ?? getOrCreateRequestId(req);
  const appError = normalizeToAppError(err);

  const errorPayload: Record<string, unknown> = {
    code: appError.code,
    message: appError.message,
    request_id: resolvedRequestId,
  };

  if (appError.details) {
    errorPayload.details = appError.details;
  }

  return new Response(
    JSON.stringify({
      ok: false,
      error: errorPayload,
    }),
    {
      status: appError.status,
      headers: {
        ...buildCorsHeaders(req),
        "Content-Type": "application/json; charset=utf-8",
        "X-Request-Id": resolvedRequestId,
      },
    },
  );
}
