import { z } from "zod";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";
import { zodErrorToAppError } from "./response.ts";

/**
 * Normalizes Indian mobile numbers into E.164 (`+91XXXXXXXXXX`) when possible,
 * preserving already-valid E.164 numbers untouched.
 */
export function normalizeIndianPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");

  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }

  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }

  const zeroPrefixedMatch = /^0([6-9]\d{9})$/.exec(cleaned);
  if (zeroPrefixedMatch?.[1]) {
    return `+91${zeroPrefixedMatch[1]}`;
  }

  const countryPrefixedMatch = /^91([6-9]\d{9})$/.exec(cleaned);
  if (countryPrefixedMatch?.[1]) {
    return `+91${countryPrefixedMatch[1]}`;
  }

  return cleaned;
}

export const e164PhoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone number must be in valid E.164 format");

const normalizedPhoneField = z
  .string()
  .transform(normalizeIndianPhone)
  .pipe(e164PhoneSchema);

const optionalTrimmedString = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional();

const optionalEmailField = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v.length === 0 ? null : v))
  .pipe(z.string().email("Must be a valid email address").nullable())
  .optional();

const optionalNormalizedPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional();

export const riderVehicleTypeSchema = z.enum([
  "basic_life_support",
  "advanced_life_support",
  "patient_transport",
]);

export const publicRiderApplicationSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: normalizedPhoneField,
    email: optionalEmailField,
    city_area: z
      .string()
      .trim()
      .min(2, "City area must be at least 2 characters")
      .max(120, "City area must be 120 characters or fewer"),
    vehicle_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(4, "Vehicle number must be at least 4 characters")
      .max(24, "Vehicle number must be 24 characters or fewer"),
    vehicle_type: riderVehicleTypeSchema,
    driving_license_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(5, "Driving license number must be at least 5 characters")
      .max(40, "Driving license number must be 40 characters or fewer"),
    experience_years: z.coerce
      .number()
      .int()
      .min(0, "Experience years cannot be negative")
      .max(60, "Experience years must be 60 or fewer")
      .nullable()
      .optional(),
    notes: optionalTrimmedString(500),
  })
  .strict();

export const inAppRiderApplicationSchema = publicRiderApplicationSchema
  .extend({
    vehicle_model: optionalTrimmedString(120),
    emergency_contact_phone: optionalNormalizedPhoneField,
  })
  .strict();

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
