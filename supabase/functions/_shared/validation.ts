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

export const uuidSchema = z.string().uuid("Must be a valid UUID");

export const panSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
    "PAN must be a valid 10-character Indian PAN (e.g., ABCDE1234F)",
  );

export const donationAmountPaiseSchema = z
  .number()
  .int()
  .min(100, "Minimum donation amount is ₹1 (100 paise)")
  .max(100_000_000, "Maximum single donation amount is ₹10,00,000");

const optionalDonationEmailField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.string().email("Must be a valid email address")),
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const optionalDonationPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const optionalPanField = z
  .union([
    z.string().trim().length(0).transform(() => null),
    z.null(),
    panSchema,
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

export const createRidePaymentOrderSchema = z
  .object({
    booking_id: uuidSchema,
  })
  .strict();

export const createCommissionSettlementOrderSchema = z.object({}).strict();

export const createDonationOrderSchema = z
  .object({
    amount_paise: donationAmountPaiseSchema,
    requires_80g: z.boolean().default(false),
    donor_name: optionalTrimmedString(120),
    donor_email: optionalDonationEmailField,
    donor_phone: optionalDonationPhoneField,
    donor_pan: optionalPanField,
    donor_address: optionalTrimmedString(500),
    notes: optionalTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.requires_80g) {
      if (!data.donor_name || data.donor_name.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_name"],
          message:
            "Donor legal name (at least 2 characters) is required for Section 80G receipt",
        });
      }

      if (!data.donor_pan) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_pan"],
          message:
            "Valid 10-character Indian PAN is required for Section 80G receipt",
        });
      }

      if (!data.donor_address || data.donor_address.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_address"],
          message:
            "Postal address (at least 5 characters) is required for Section 80G receipt",
        });
      }

      if (!data.donor_email && !data.donor_phone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_email"],
          message:
            "At least one contact method (email or phone) is required for Section 80G receipt",
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    donor_name:
      data.donor_name && data.donor_name.trim().length > 0
        ? data.donor_name.trim()
        : "Anonymous Well-Wisher",
    donor_email: data.donor_email ?? null,
    donor_phone: data.donor_phone ?? null,
    donor_pan: data.donor_pan ?? null,
    donor_address: data.donor_address ?? null,
    notes: data.notes ?? null,
  }));

export const reconcileRazorpayOrderSchema = z
  .object({
    entity_type: z.enum(["ride_payment", "commission_settlement", "donation"]),
    razorpay_order_id: z
      .string()
      .trim()
      .min(6, "Razorpay order ID is required")
      .max(128, "Razorpay order ID is too long"),
    mock_status: z.enum(["captured", "failed", "created"]).optional(),
  })
  .strict();

export const coordinateSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

const optionalBookingPhoneField = z
  .union([
    z
      .string()
      .trim()
      .length(0)
      .transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional();

export const createBookingSchema = z
  .object({
    pickup: coordinateSchema,
    pickup_address: z
      .string()
      .trim()
      .min(3, "Pickup address must be at least 3 characters")
      .max(500, "Pickup address must be 500 characters or fewer"),
    pickup_landmark: optionalTrimmedString(200),
    destination: coordinateSchema,
    destination_address: z
      .string()
      .trim()
      .min(3, "Destination address must be at least 3 characters")
      .max(500, "Destination address must be 500 characters or fewer"),
    payment_method: z.enum(["cash", "online"]).default("cash"),
    patient_name: optionalTrimmedString(120),
    patient_phone: optionalBookingPhoneField,
    emergency_notes: optionalTrimmedString(500),
  })
  .strict();

export const respondBookingOfferSchema = z
  .object({
    offer_id: uuidSchema,
    action: z.enum(["accept", "reject"]),
    reason: optionalTrimmedString(500),
  })
  .strict();

export const cancelBookingSchema = z
  .object({
    booking_id: uuidSchema,
    reason: optionalTrimmedString(500),
    idempotency_key: uuidSchema.optional(),
  })
  .strict();

export const adminAssignRiderSchema = z
  .object({
    booking_id: uuidSchema,
    rider_id: uuidSchema,
    reason: z
      .string()
      .trim()
      .min(3, "Assignment reason must be at least 3 characters")
      .max(500, "Assignment reason must be 500 characters or fewer"),
  })
  .strict();

export const updateRideStatusSchema = z
  .object({
    booking_id: uuidSchema,
    next_status: z.enum([
      "driver_en_route",
      "arrived_at_pickup",
      "in_progress",
      "completed",
    ]),
    rider_reported_fare_paise: z
      .number()
      .int()
      .min(0)
      .max(2_147_483_647, "Reported fare exceeds maximum supported integer")
      .nullable()
      .optional(),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.next_status !== "completed" &&
      data.rider_reported_fare_paise !== undefined &&
      data.rider_reported_fare_paise !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rider_reported_fare_paise"],
        message:
          "rider_reported_fare_paise can only be provided when next_status is 'completed'",
      });
    }
  });

export const requestFareChangeSchema = z
  .object({
    booking_id: uuidSchema,
    proposed_fare_paise: z
      .number()
      .int()
      .min(0)
      .max(2_147_483_647, "Proposed fare exceeds maximum supported integer"),
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason must be 500 characters or fewer"),
  })
  .strict();

export const respondFareChangeSchema = z
  .object({
    request_id: uuidSchema,
    decision: z.enum(["approved", "rejected"]),
  })
  .strict();

const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;

const BLOOD_REQUEST_URGENCIES = ["normal", "urgent", "critical"] as const;

// deno-lint-ignore no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001f\u007f]/;
const URL_OR_DOMAIN_REGEX =
  /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(?:com|in|org|net|io|co|xyz|info|biz|link|ly|me|app)\b)/i;

const safeBroadcastTextField = (
  minLen: number,
  maxLen: number,
  label: string,
) =>
  z
    .string()
    .trim()
    .min(minLen, `${label} must be at least ${minLen} characters`)
    .max(maxLen, `${label} must be ${maxLen} characters or fewer`)
    .refine(
      (value) => !CONTROL_CHARS_REGEX.test(value),
      `${label} cannot contain line breaks or control characters`,
    )
    .refine(
      (value) => !URL_OR_DOMAIN_REGEX.test(value),
      `${label} cannot contain URLs or website links`,
    )
    .transform((value) => value.replace(/\s+/g, " "));

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

const optionalPastOrTodayDateField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, "Date must be a valid YYYY-MM-DD calendar date")
      .refine(
        (value) => value <= new Date().toISOString().slice(0, 10),
        "Date cannot be in the future",
      ),
  ])
  .optional();

const optionalIsoTimestampField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        "Timestamp must be a valid ISO-8601 date-time",
      )
      .transform((value) => new Date(value).toISOString()),
  ])
  .optional();

const optionalContactEmailField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.string().email("Must be a valid email address")),
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

const optionalContactPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v));

export const publicBloodDonorRegisterSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: normalizedPhoneField,
    email: optionalContactEmailField,
    blood_group: z.enum(BLOOD_GROUPS),
    age: z
      .union([
        z.null(),
        z.coerce
          .number()
          .int("Age must be a whole number")
          .min(18, "Donor age must be at least 18")
          .max(65, "Donor age must be 65 or younger"),
      ])
      .optional(),
    city_area: z
      .string()
      .trim()
      .min(2, "City area must be at least 2 characters")
      .max(120, "City area must be 120 characters or fewer"),
    last_donated_on: optionalPastOrTodayDateField,
    is_available: z.boolean().default(true),
    notes: optionalTrimmedString(500),
  })
  .strict();

export const publicBloodRequestSchema = z
  .object({
    requester_name: safeBroadcastTextField(2, 120, "Requester name"),
    requester_phone: normalizedPhoneField,
    patient_name: safeBroadcastTextField(2, 120, "Patient name"),
    blood_group: z.enum(BLOOD_GROUPS),
    units_required: z
      .number()
      .int("Units required must be a whole number")
      .min(1, "At least 1 unit is required")
      .max(20, "Maximum 20 units per request")
      .default(1),
    urgency: z.enum(BLOOD_REQUEST_URGENCIES).default("normal"),
    hospital_name: safeBroadcastTextField(2, 200, "Hospital name"),
    hospital_address: z
      .string()
      .trim()
      .min(5, "Hospital address must be at least 5 characters")
      .max(500, "Hospital address must be 500 characters or fewer"),
    needed_by: optionalIsoTimestampField,
  })
  .strict();

export const adminBroadcastBloodRequestSchema = z
  .object({
    request_id: uuidSchema,
    force_rebroadcast: z.boolean().default(false),
    include_general_app_users: z.boolean().default(true),
    reason: optionalTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.force_rebroadcast &&
      (!data.reason || data.reason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "A reason (at least 3 characters) is required when force_rebroadcast is true",
      });
    }
  });

export const publicContactEnquirySchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: optionalContactPhoneField,
    email: optionalContactEmailField,
    subject: z
      .string()
      .trim()
      .min(2, "Subject must be at least 2 characters")
      .max(200, "Subject must be 200 characters or fewer"),
    message: z
      .string()
      .trim()
      .min(10, "Message must be at least 10 characters")
      .max(2000, "Message must be 2000 characters or fewer"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.phone && !data.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "At least one contact method (phone or email) is required",
      });
    }
  });

export const dispatchNotificationSchema = z
  .object({
    user_id: uuidSchema,
    type: z
      .string()
      .trim()
      .min(2, "Notification type must be at least 2 characters")
      .max(100, "Notification type must be 100 characters or fewer"),
    title: z
      .string()
      .trim()
      .min(1, "Notification title is required")
      .max(200, "Notification title must be 200 characters or fewer"),
    body: z
      .string()
      .trim()
      .min(1, "Notification body is required")
      .max(1000, "Notification body must be 1000 characters or fewer"),
    data: z.record(z.string(), z.unknown()).optional(),
    send_sms: z.boolean().default(false),
  })
  .strict();

export const v2LocationPointSchema = coordinateSchema
  .extend({
    address: z
      .string()
      .trim()
      .min(3, "Address must be at least 3 characters")
      .max(500, "Address must be 500 characters or fewer"),
  })
  .strict();

export const createAmbulanceRequestSchema = z
  .object({
    pickup: v2LocationPointSchema,
    destination: v2LocationPointSchema,
    idempotency_key: uuidSchema.optional(),
  })
  .strict();

export const deliverBookingNotificationsSchema = z
  .object({
    batch_size: z.number().int().min(1).max(100).default(50),
    request_id: uuidSchema.nullable().optional(),
    notification_ids: z.array(uuidSchema).max(100).nullable().optional(),
  })
  .strict();

export const ambulanceCategorySchema = z.enum(["basic", "medium", "advanced"]);

export const v2ComparisonSortSchema = z.enum([
  "accepted_at",
  "fare_asc",
  "rating_desc",
]);

export const getRequestResponsesQuerySchema = z
  .object({
    request_id: uuidSchema,
    category: ambulanceCategorySchema.nullable().optional(),
    sort: v2ComparisonSortSchema.default("accepted_at"),
  })
  .strict();

export const getAmbulanceProfileQuerySchema = z
  .object({
    response_id: uuidSchema,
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

// ---------------------------------------------------------------------------
// Phase 09c: medical aid (ADR-015)
// ---------------------------------------------------------------------------

/**
 * Payload for `POST /functions/v1/public-aid-application` (field `payload`
 * of the multipart body). Amounts are whole rupees; the Edge Function stores
 * paise. Copy of `packages/shared/src/schemas/medical-aid-api.ts`: keep in sync.
 */
const aid_INDIAN_MOBILE = /^\+91[6-9]\d{9}$/

const aid_indianMobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, "").replace(/^(\+91|91|0)(?=[6-9]\d{9}$)/, ""))
  .transform((v) => (/^[6-9]\d{9}$/.test(v) ? `+91${v}` : v))
  .pipe(z.string().regex(aid_INDIAN_MOBILE, "Enter a valid 10-digit Indian mobile number."))

const aid_text = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`)

const aid_optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))

const aid_rupees = (min: number, max: number, label: string) =>
  z
    .number(`${label} must be a number.`)
    .int(`${label} must be a whole number of rupees.`)
    .min(min, `${label} must be at least ₹${min}.`)
    .max(max, `${label} is too large.`)

export const MEDICAL_AID_RELATIONS = [
  "Self",
  "Parent",
  "Spouse",
  "Child",
  "Sibling",
  "Other relative",
  "Other",
] as const

export const publicMedicalAidApplicationSchema = z
  .object({
    applicant_name: aid_text(2, 80, "Applicant name"),
    relation: z.enum(MEDICAL_AID_RELATIONS),
    phone: aid_indianMobile,
    alt_phone: z
      .union([z.literal(""), z.null(), aid_indianMobile])
      .optional()
      .transform((v) => (v ? v : null)),
    email: z
      .union([z.literal(""), z.null(), z.string().trim().toLowerCase().email("Enter a valid email address.").max(254)])
      .optional()
      .transform((v) => (v ? v : null)),
    city: aid_text(2, 80, "City"),
    address: aid_text(2, 300, "Address"),
    patient_name: aid_text(2, 80, "Patient name"),
    patient_age: z.number().int().min(0).max(120),
    patient_gender: z.enum(["Female", "Male", "Other"]),
    diagnosis: aid_text(2, 300, "Diagnosis"),
    admission_status: z.enum(["admitted", "scheduled"]),
    hospital_name: aid_text(2, 160, "Hospital name"),
    hospital_city: aid_text(2, 80, "Hospital city"),
    treating_doctor: aid_text(2, 80, "Treating doctor"),
    estimated_cost: aid_rupees(1000, 100_000_000, "Estimated cost"),
    monthly_income: aid_rupees(0, 100_000_000, "Monthly income"),
    family_members: z.number().int().min(1).max(30),
    amount_requested: aid_rupees(1000, 100_000_000, "Amount requested"),
    other_support: aid_optionalText(500, "Other support"),
  })
  .strict()
  .refine((d) => d.amount_requested <= d.estimated_cost, {
    path: ["amount_requested"],
    message: "Amount requested can't be more than the estimated cost.",
  })

export type PublicMedicalAidApplicationInput = z.infer<
  typeof publicMedicalAidApplicationSchema
>

/** Multipart file fields and their limits. */
export const MEDICAL_AID_FILE_FIELDS = {
  cost_estimate: { kind: "cost_estimate", min: 1, max: 1 },
  medical_reports: { kind: "medical_report", min: 1, max: 5 },
  id_income_proof: { kind: "id_income_proof", min: 1, max: 5 },
} as const

export const MEDICAL_AID_MAX_FILE_BYTES = 5 * 1024 * 1024
export const MEDICAL_AID_FILE_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

