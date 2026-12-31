/**
 * New `Idempotency-Key` (UUID v4) for a side-effecting request
 * (`docs/api-contracts.md` §1.2).
 *
 * Rule: create one key per submission attempt and reuse it when the user
 * retries the same submission; create a new key only when the data changes.
 */
export function createIdempotencyKey(): string {
  return crypto.randomUUID()
}
