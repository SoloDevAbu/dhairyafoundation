import { ERROR_CODES, type ErrorCode } from "@workspace/shared"

/** The part of a Supabase `PostgrestError` this parser needs. */
export interface RpcErrorLike {
  message: string
  code?: string
}

export interface ParsedRpcError {
  code: ErrorCode
  /** Backend message. Show `getErrorMessage(code)` to users instead. */
  message: string
}

const DOMAIN_ERROR = /^\[([A-Z_]+)\]\s*([\s\S]*)$/
const KNOWN_CODES = new Set<string>(Object.values(ERROR_CODES))

/**
 * Parses an RPC error raised with the backend convention
 * `RAISE EXCEPTION '[ERROR_CODE] message'` (`docs/api-contracts.md` §2.3).
 * Anything else becomes `INTERNAL_ERROR`, so raw Postgres text never reaches
 * the UI.
 */
export function parseRpcError(
  error: RpcErrorLike | null | undefined
): ParsedRpcError | null {
  if (!error) return null

  const match = DOMAIN_ERROR.exec(error.message?.trim() ?? "")
  if (match && KNOWN_CODES.has(match[1]!)) {
    return { code: match[1] as ErrorCode, message: match[2]!.trim() }
  }

  return {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: "Unexpected server error.",
  }
}
