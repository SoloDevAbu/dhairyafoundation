import type { ErrorCode } from "../constants/error-codes"

/**
 * Pagination metadata included on paginated list responses.
 */
export interface PaginationMeta {
  page: number
  page_size: number
  total: number
  total_pages: number
}

/**
 * Standard metadata attached to every successful API envelope.
 */
export interface ApiMeta {
  request_id: string
  timestamp: string
  pagination?: PaginationMeta
}

/**
 * Canonical API success response envelope (`docs/api-contracts.md` §2.1).
 */
export interface ApiSuccessResponse<T> {
  ok: true
  data: T
  meta: ApiMeta
}

/**
 * Canonical API error payload (`docs/api-contracts.md` §2.2).
 */
export interface ApiErrorDetail {
  code: ErrorCode
  message: string
  details?: Record<string, unknown>
  request_id: string
}

/**
 * Canonical API error response envelope (`docs/api-contracts.md` §2.2).
 */
export interface ApiErrorResponse {
  ok: false
  error: ApiErrorDetail
}

/**
 * Discriminated union of canonical API responses.
 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse
