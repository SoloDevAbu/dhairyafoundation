import { z } from "zod"
import { BLOOD_GROUPS, DEFAULT_OPERATIONAL_CONFIG } from "../constants/domain"

/**
 * RFC 4122 UUID validator.
 */
export const uuidSchema = z.string().uuid("Must be a valid UUID")

/**
 * Strict E.164 international phone number validator.
 */
export const e164PhoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone number must be in valid E.164 format")

/**
 * Normalizes Indian mobile numbers into E.164 (`+91XXXXXXXXXX`) when possible,
 * preserving already-valid E.164 numbers untouched. Invalid inputs are returned
 * stripped so downstream `e164PhoneSchema` validation fails deterministically.
 */
export function normalizeIndianPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "")

  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned
  }

  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`
  }

  const zeroPrefixedMatch = /^0([6-9]\d{9})$/.exec(cleaned)
  if (zeroPrefixedMatch?.[1]) {
    return `+91${zeroPrefixedMatch[1]}`
  }

  const countryPrefixedMatch = /^91([6-9]\d{9})$/.exec(cleaned)
  if (countryPrefixedMatch?.[1]) {
    return `+91${countryPrefixedMatch[1]}`
  }

  return cleaned
}

/**
 * WGS84 geographic coordinate validator.
 */
export const coordinateSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
})
export type Coordinate = z.infer<typeof coordinateSchema>

/**
 * Non-negative integer monetary value in paise (100 paise = ₹1 INR).
 */
export const paiseSchema = z.number().int().min(0)

/**
 * Commission rate in basis points (0..5000, where 100 bps = 1.00%).
 */
export const commissionRateBpsSchema = z.number().int().min(0).max(5000)

/**
 * Validated Indian Income Tax PAN (uppercase 10-character alphanumeric format).
 */
export const panSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
    "PAN must be a valid 10-character Indian PAN (e.g., ABCDE1234F)",
  )

/**
 * Donation amount validator in paise (₹1 to ₹10,00,000).
 */
export const donationAmountPaiseSchema = z
  .number()
  .int()
  .min(100, "Minimum donation amount is ₹1 (100 paise)")
  .max(100_000_000, "Maximum single donation amount is ₹10,00,000")

/**
 * Supported human blood groups.
 */
export const bloodGroupSchema = z.enum(BLOOD_GROUPS)

/**
 * Standard pagination & sort-direction query validator.
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce
    .number()
    .int()
    .min(1)
    .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
    .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  sort_dir: z.enum(["asc", "desc"]).default("desc"),
})
export type PaginationQuery = z.infer<typeof paginationQuerySchema>

/**
 * Payload schema for `GET /functions/v1/health` response `data`.
 */
export const healthResponseDataSchema = z.object({
  status: z.literal("healthy"),
  service: z.literal("dhairyafoundation-backend"),
  environment: z.enum(["local", "staging", "production"]),
  database: z.object({
    connected: z.literal(true),
    postgis_version: z.string().min(1),
    server_time_utc: z.string().min(1),
  }),
})
export type HealthResponseData = z.infer<typeof healthResponseDataSchema>
