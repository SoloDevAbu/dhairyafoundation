import { type z } from "zod";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";
import { zodErrorToAppError } from "./response.ts";

/**
 * Parses and validates a JSON request body against a Zod schema.
 * Rejects malformed JSON with `INVALID_JSON` and schema failures with `VALIDATION_ERROR`.
 */
export async function parseJsonBody<T>(
  req: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  const rawText = await req.text();
  if (!rawText || rawText.trim().length === 0) {
    throw new AppError(
      ERROR_CODES.INVALID_JSON,
      "Request body must be valid JSON.",
      400,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new AppError(
      ERROR_CODES.INVALID_JSON,
      "Request body contains malformed JSON.",
      400,
      undefined,
      err,
    );
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw zodErrorToAppError(result.error);
  }

  return result.data;
}
