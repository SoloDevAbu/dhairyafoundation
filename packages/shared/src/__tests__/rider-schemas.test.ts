import { describe, expect, it } from "vitest"
import {
  adminReviewRiderApplicationSchema,
  adminSetRiderStatusSchema,
  adminVerifyRiderDocumentSchema,
  inAppRiderApplicationSchema,
  publicRiderApplicationSchema,
  registerRiderDocumentSchema,
  riderEligibilityStatusSchema,
  setRiderOnlineStatusSchema,
  updateMyRiderProfileSchema,
} from "../schemas/rider"

const VALID_UUID = "11111111-1111-4111-8111-111111111111"

describe("publicRiderApplicationSchema and inAppRiderApplicationSchema", () => {
  it("normalizes Indian phone and uppercases vehicle/license fields", () => {
    const parsed = publicRiderApplicationSchema.parse({
      full_name: "  Vikram Bora  ",
      phone: "98765 43210",
      email: "  VIKRAM@EXAMPLE.COM ",
      city_area: "Tarapur, Silchar",
      vehicle_number: " as11ab1234 ",
      vehicle_type: "basic_life_support",
      driving_license_number: " as11-2020001234 ",
      experience_years: "4",
      notes: "   ",
    })

    expect(parsed).toEqual({
      full_name: "Vikram Bora",
      phone: "+919876543210",
      email: "vikram@example.com",
      city_area: "Tarapur, Silchar",
      vehicle_number: "AS11AB1234",
      vehicle_type: "basic_life_support",
      driving_license_number: "AS11-2020001234",
      experience_years: 4,
      notes: null,
    })
  })

  it("supports vehicle_model and normalized emergency_contact_phone in in-app applications", () => {
    const parsed = inAppRiderApplicationSchema.parse({
      full_name: "Anil Das",
      phone: "09876543210",
      city_area: "Ambicapatty",
      vehicle_number: "AS11XY9999",
      vehicle_type: "advanced_life_support",
      vehicle_model: "Force Traveller",
      driving_license_number: "DL-99887766",
      emergency_contact_phone: "919876543211",
    })

    expect(parsed.phone).toBe("+919876543210")
    expect(parsed.emergency_contact_phone).toBe("+919876543211")
    expect(parsed.vehicle_model).toBe("Force Traveller")
  })

  it("rejects invalid vehicle types, bad phones, and extra strict fields", () => {
    expect(
      publicRiderApplicationSchema.safeParse({
        full_name: "Test Rider",
        phone: "12345",
        city_area: "Silchar",
        vehicle_number: "AS11AB1234",
        vehicle_type: "helicopter",
        driving_license_number: "DL123456",
      }).success,
    ).toBe(false)

    expect(
      publicRiderApplicationSchema.safeParse({
        full_name: "Test Rider",
        phone: "+919876543210",
        city_area: "Silchar",
        vehicle_number: "AS11AB1234",
        vehicle_type: "patient_transport",
        driving_license_number: "DL123456",
        status: "approved",
      }).success,
    ).toBe(false)
  })
})

describe("registerRiderDocumentSchema", () => {
  it("accepts valid private storage paths, MIME types, and file sizes", () => {
    expect(
      registerRiderDocumentSchema.safeParse({
        document_type: "driving_license",
        storage_path: `${VALID_UUID}/driving_license/license.pdf`,
        mime_type: "application/pdf",
        file_size_bytes: 1024 * 500,
      }).success,
    ).toBe(true)
  })

  it("rejects traversal paths, leading slashes, invalid MIME types, and oversized files", () => {
    expect(
      registerRiderDocumentSchema.safeParse({
        document_type: "driving_license",
        storage_path: `../${VALID_UUID}/driving_license/license.pdf`,
        mime_type: "application/pdf",
        file_size_bytes: 1000,
      }).success,
    ).toBe(false)

    expect(
      registerRiderDocumentSchema.safeParse({
        document_type: "driving_license",
        storage_path: `/${VALID_UUID}/driving_license/license.pdf`,
        mime_type: "application/pdf",
        file_size_bytes: 1000,
      }).success,
    ).toBe(false)

    expect(
      registerRiderDocumentSchema.safeParse({
        document_type: "driving_license",
        storage_path: `${VALID_UUID}/driving_license/script.sh`,
        mime_type: "text/plain",
        file_size_bytes: 1000,
      }).success,
    ).toBe(false)

    expect(
      registerRiderDocumentSchema.safeParse({
        document_type: "driving_license",
        storage_path: `${VALID_UUID}/driving_license/huge.png`,
        mime_type: "image/png",
        file_size_bytes: 5 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false)
  })
})

describe("updateMyRiderProfileSchema, setRiderOnlineStatusSchema & eligibility", () => {
  it("validates partial rider profile updates and blocks empty/protected payloads", () => {
    expect(
      updateMyRiderProfileSchema.parse({
        vehicle_number: " as11zz0001 ",
        emergency_contact_phone: "9876543210",
      }),
    ).toEqual({
      vehicle_number: "AS11ZZ0001",
      emergency_contact_phone: "+919876543210",
    })

    expect(updateMyRiderProfileSchema.safeParse({}).success).toBe(false)
    expect(
      updateMyRiderProfileSchema.safeParse({
        vehicle_number: "AS11ZZ0001",
        commission_due_paise: 0,
      }).success,
    ).toBe(false)
  })

  it("validates setRiderOnlineStatusSchema and riderEligibilityStatusSchema", () => {
    expect(setRiderOnlineStatusSchema.parse({ is_online: true })).toEqual({
      is_online: true,
    })
    expect(setRiderOnlineStatusSchema.safeParse({ is_online: "yes" }).success).toBe(
      false,
    )

    expect(
      riderEligibilityStatusSchema.safeParse({
        rider_id: VALID_UUID,
        is_eligible: false,
        checks: {
          account_active: true,
          rider_approved: true,
          is_online: false,
          within_cash_dues_limit: false,
          no_active_booking: true,
          location_fresh: true,
          within_service_area: true,
        },
        dues_summary: {
          unpaid_cash_rides_count: 5,
          max_unpaid_cash_rides: 5,
          commission_due_paise: 1200,
          is_dues_blocked: true,
        },
        blocking_reasons: ["RIDER_OFFLINE", "COMMISSION_DUES_LIMIT_REACHED"],
      }).success,
    ).toBe(true)
  })
})

describe("Admin rider review, document verification, and status schemas", () => {
  it("requires reasons on rejection/suspension and allows optional reason on approval", () => {
    expect(
      adminReviewRiderApplicationSchema.safeParse({
        application_id: VALID_UUID,
        decision: "rejected",
      }).success,
    ).toBe(false)

    expect(
      adminReviewRiderApplicationSchema.safeParse({
        application_id: VALID_UUID,
        decision: "approved",
        linked_user_id: VALID_UUID,
      }).success,
    ).toBe(true)

    expect(
      adminVerifyRiderDocumentSchema.safeParse({
        document_id: VALID_UUID,
        status: "rejected",
        reason: "  ",
      }).success,
    ).toBe(false)

    expect(
      adminVerifyRiderDocumentSchema.safeParse({
        document_id: VALID_UUID,
        status: "verified",
      }).success,
    ).toBe(true)

    expect(
      adminSetRiderStatusSchema.safeParse({
        rider_id: VALID_UUID,
        approval_status: "suspended",
      }).success,
    ).toBe(false)

    expect(
      adminSetRiderStatusSchema.safeParse({
        rider_id: VALID_UUID,
        approval_status: "suspended",
        reason: "Expired ambulance permit",
      }).success,
    ).toBe(true)
  })
})
