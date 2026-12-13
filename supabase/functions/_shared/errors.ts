import {
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  type ErrorCode,
} from "./error-codes.ts"

/**
 * Typed domain error serialized into the canonical API error envelope.
 */
export class AppError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly details?: Record<string, unknown>
  override readonly cause?: unknown

  constructor(
    code: ErrorCode,
    message: string,
    status?: number,
    details?: Record<string, unknown>,
    cause?: unknown
  ) {
    super(message)
    this.name = "AppError"
    this.code = code
    this.status = status ?? ERROR_HTTP_STATUS[code]
    this.details = details
    this.cause = cause
  }
}

interface PgErrorLike {
  code?: unknown
  message?: unknown
}

function isErrorCode(value: string): value is ErrorCode {
  return Object.prototype.hasOwnProperty.call(ERROR_HTTP_STATUS, value)
}

/**
 * Parses PostgreSQL / PostgREST errors into canonical `AppError` instances
 * without exposing raw SQL or internal database details to clients.
 */
export function parsePgError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err
  }

  const pgErr = (
    typeof err === "object" && err !== null ? err : {}
  ) as PgErrorLike
  const pgCode = typeof pgErr.code === "string" ? pgErr.code : undefined
  const rawMessage = typeof pgErr.message === "string" ? pgErr.message : ""

  if (pgCode === "P0001") {
    const match = /^\[([A-Z0-9_]+)\]\s*(.*)$/.exec(rawMessage.trim())
    const extractedCode = match?.[1]
    if (extractedCode && isErrorCode(extractedCode)) {
      const cleanMessage =
        match?.[2]?.trim() || "Request could not be completed."
      return new AppError(
        extractedCode,
        cleanMessage,
        ERROR_HTTP_STATUS[extractedCode],
        undefined,
        err
      )
    }

    return new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      "An unexpected internal error occurred.",
      500,
      undefined,
      err
    )
  }

  switch (pgCode) {
    case "23505":
      return new AppError(
        ERROR_CODES.CONFLICT,
        "Resource already exists or conflicts with an existing record.",
        409,
        undefined,
        err
      )
    case "23503":
      return new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Referenced resource does not exist.",
        400,
        undefined,
        err
      )
    case "23514":
      return new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Input violates a data constraint.",
        400,
        undefined,
        err
      )
    case "22003":
      return new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Numeric input value is out of allowed range.",
        400,
        undefined,
        err
      )
    case "40P01":
      return new AppError(
        ERROR_CODES.CONFLICT,
        "Request conflicted with a concurrent update. Please retry.",
        409,
        undefined,
        err
      )
    case "42501":
      return new AppError(
        ERROR_CODES.FORBIDDEN,
        "You do not have permission to perform this action.",
        403,
        undefined,
        err
      )
    default:
      return new AppError(
        ERROR_CODES.INTERNAL_ERROR,
        "An unexpected internal error occurred.",
        500,
        undefined,
        err
      )
  }
}
