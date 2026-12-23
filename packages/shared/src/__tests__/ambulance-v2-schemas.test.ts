import { describe, expect, it } from "vitest"
import {
  AMBULANCE_CATEGORIES,
  DOCUMENT_VERIFICATION_STATUSES,
  RIDER_APPROVAL_STATUSES,
} from "../constants/domain"
import {
  adminReviewDriverSchema,
  ambulanceFacilityAssignmentSchema,
  ambulanceFacilitySummarySchema,
  ambulancePhotoRecordSchema,
  ambulanceProfileRecordSchema,
  availableSlotItemSchema,
  blockDriverAvailabilitySchema,
  computeOccupiedMinutes,
  computePlannedDurationMinutes,
  driverCalendarQuerySchema,
  driverKycDocumentMapSchema,
  driverPortraitRecordSchema,
  driverRatePaisePerKmSchema,
  driverRateRupeesPerKmSchema,
  driverServiceLocationSchema,
  driverV2EligibilitySchema,
  estimateV2FarePaise,
  localTimeToMinutes,
  normalizeVehicleRegistration,
  normalizedVehicleRegistrationSchema,
  overnightWindowMinutes,
  parseRupeesPerKmToPaise,
  previewDriverAvailableSlotsSchema,
  registerAmbulanceSchema,
  resolveServiceCityInputSchema,
  serviceCitySummarySchema,
  setDriverScheduleSchema,
  setRequestAvailabilitySchema,
  submitDriverApplicationSchema,
  updateDriverRateSchema,
  weeklyAvailabilityWindowSchema,
} from "../schemas/ambulance-v2"

const UUID_1 = "11111111-1111-4111-8111-111111111111"
const UUID_2 = "22222222-2222-4222-8222-222222222222"
const UUID_3 = "33333333-3333-4333-8333-333333333333"

describe("Phase 12.1 service city & driver service location schemas", () => {
  it("validates service city summaries and pickup coordinates", () => {
    const city = serviceCitySummarySchema.parse({
      id: UUID_1,
      code: "pune",
      label: "Pune",
    })
    expect(city.code).toBe("pune")

    expect(
      serviceCitySummarySchema.safeParse({
        id: UUID_1,
        code: "Pune_City",
        label: "Pune",
      }).success,
    ).toBe(false)

    expect(
      resolveServiceCityInputSchema.safeParse({ lat: 18.5204, lng: 73.8567 })
        .success,
    ).toBe(true)
    expect(
      resolveServiceCityInputSchema.safeParse({ lat: 95, lng: 73.8567 }).success,
    ).toBe(false)
    expect(
      resolveServiceCityInputSchema.safeParse({ lat: 18.5204, lng: 185 })
        .success,
    ).toBe(false)

    const membership = driverServiceLocationSchema.parse({
      id: UUID_1,
      rider_id: UUID_2,
      city_id: UUID_3,
      approval_status: RIDER_APPROVAL_STATUSES[0],
      is_active: true,
    })
    expect(membership.approval_status).toBe("pending")
  })
})

describe("Phase 12.2 ambulance profile & facility schemas", () => {
  it("normalizes registration numbers and rejects invalid formats", () => {
    expect(normalizeVehicleRegistration(" mh-12 ab 1234 ")).toBe("MH12AB1234")
    expect(normalizeVehicleRegistration("as_11-xy 9999")).toBe("AS11XY9999")

    expect(
      normalizedVehicleRegistrationSchema.parse("  mh-12  ab-1234 "),
    ).toBe("MH12AB1234")

    expect(normalizedVehicleRegistrationSchema.safeParse("AB").success).toBe(
      false,
    )
    expect(
      normalizedVehicleRegistrationSchema.safeParse("MH12!@#").success,
    ).toBe(false)
  })

  it("validates V2 ambulance categories, deduplicated facility IDs, and facility catalogue items", () => {
    for (const category of AMBULANCE_CATEGORIES) {
      const parsed = registerAmbulanceSchema.parse({
        registration_number: "mh-12-ab-1234",
        model: "Force Traveller",
        category,
        facility_ids: [UUID_1, UUID_2, UUID_1],
      })
      expect(parsed.registration_number).toBe("MH12AB1234")
      expect(parsed.category).toBe(category)
      expect(parsed.facility_ids).toEqual([UUID_1, UUID_2])
    }

    // Legacy vehicle_type values must NOT pass V2 ambulance category schema
    expect(
      registerAmbulanceSchema.safeParse({
        registration_number: "MH12AB1234",
        model: "Force Traveller",
        category: "basic_life_support",
        facility_ids: [],
      }).success,
    ).toBe(false)
    expect(
      registerAmbulanceSchema.safeParse({
        registration_number: "MH12AB1234",
        model: "Force Traveller",
        category: "patient_transport",
        facility_ids: [],
      }).success,
    ).toBe(false)

    const facility = ambulanceFacilitySummarySchema.parse({
      id: UUID_1,
      code: "oxygen_cylinder",
      label: "Oxygen Cylinder",
    })
    expect(facility.code).toBe("oxygen_cylinder")

    const profile = ambulanceProfileRecordSchema.parse({
      id: UUID_1,
      rider_id: UUID_2,
      registration_number: "MH12AB1234",
      model: "Tata Winger",
      category: "medium",
      review_status: "pending",
      is_primary: true,
    })
    expect(profile.review_status).toBe("pending")

    const assignment = ambulanceFacilityAssignmentSchema.parse({
      id: UUID_1,
      ambulance_id: UUID_2,
      facility_id: UUID_3,
      verification_status: DOCUMENT_VERIFICATION_STATUSES[1],
    })
    expect(assignment.verification_status).toBe("verified")
  })
})

describe("Phase 12.3 individual driver rate & V2 fare estimation schemas", () => {
  it("validates positive integer paise rates and rejects zero, negative, and non-integers", () => {
    expect(driverRatePaisePerKmSchema.parse(2000)).toBe(2000)
    expect(driverRatePaisePerKmSchema.parse(1)).toBe(1)

    expect(driverRatePaisePerKmSchema.safeParse(0).success).toBe(false)
    expect(driverRatePaisePerKmSchema.safeParse(-100).success).toBe(false)
    expect(driverRatePaisePerKmSchema.safeParse(15.5).success).toBe(false)

    expect(
      updateDriverRateSchema.parse({ rate_paise_per_km: 2500 }).rate_paise_per_km,
    ).toBe(2500)
    expect(
      updateDriverRateSchema.safeParse({ rate_paise_per_km: 0 }).success,
    ).toBe(false)
  })

  it("converts rupees/km with up to 2 decimal places into exact integer paise and rejects >2 decimals, zero, or negative", () => {
    expect(parseRupeesPerKmToPaise(20)).toBe(2000)
    expect(parseRupeesPerKmToPaise(19.99)).toBe(1999)
    expect(parseRupeesPerKmToPaise("15.5")).toBe(1550)
    expect(parseRupeesPerKmToPaise("15.50")).toBe(1550)
    expect(parseRupeesPerKmToPaise("0.01")).toBe(1)

    expect(driverRateRupeesPerKmSchema.parse("25.75")).toBe(2575)
    expect(driverRateRupeesPerKmSchema.parse(30.5)).toBe(3050)

    for (const invalid of [
      0,
      "0",
      "0.00",
      -10,
      "-5.5",
      15.123,
      "15.123",
      "15.999",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "abc",
      "",
    ]) {
      expect(driverRateRupeesPerKmSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it("estimates V2 fare in integer paise using half-up rounding", () => {
    // 150,000 m at 2,000 paise/km = 300,000 paise
    expect(estimateV2FarePaise(150_000, 2000)).toBe(300_000)
    // Half-up tie: 500 m * 1 paise/km / 1000 = 0.5 -> 1 paise
    expect(estimateV2FarePaise(500, 1)).toBe(1)
    // Below half: 499 m * 1 paise/km / 1000 = 0.499 -> 0 paise
    expect(estimateV2FarePaise(499, 1)).toBe(0)
    // Two drivers with different rates on same 150 km route
    expect(estimateV2FarePaise(150_000, 1500)).toBe(225_000)
    expect(estimateV2FarePaise(150_000, 2200)).toBe(330_000)

    expect(() => estimateV2FarePaise(0, 2000)).toThrow()
    expect(() => estimateV2FarePaise(1000, 0)).toThrow()
  })
})

describe("Phase 13 driver registration, display media & V2 eligibility schemas", () => {
  it("validates driver portrait and ambulance photo asset records", () => {
    const portrait = driverPortraitRecordSchema.parse({
      id: UUID_1,
      rider_id: UUID_2,
      storage_path: `${UUID_3}/driver-portrait/123-abc.png`,
      mime_type: "image/png",
      file_size_bytes: 2048,
      version: 1,
      review_status: "pending",
      is_current: true,
    })
    expect(portrait.review_status).toBe("pending")

    const photo = ambulancePhotoRecordSchema.parse({
      id: UUID_1,
      ambulance_id: UUID_2,
      rider_id: UUID_3,
      storage_path: `${UUID_3}/ambulance-photo/${UUID_2}/123-abc.webp`,
      mime_type: "image/webp",
      file_size_bytes: 4096,
      version: 2,
      review_status: "approved",
      is_current: true,
    })
    expect(photo.version).toBe(2)

    expect(
      driverPortraitRecordSchema.safeParse({
        id: UUID_1,
        rider_id: UUID_2,
        storage_path: `${UUID_3}/driver-portrait/doc.pdf`,
        mime_type: "application/pdf",
        file_size_bytes: 2048,
        version: 1,
        review_status: "pending",
        is_current: true,
      }).success,
    ).toBe(false)
  })

  it("enforces all 5 KYC documents and validates submitDriverApplicationSchema", () => {
    const docs = driverKycDocumentMapSchema.parse({
      driving_license: UUID_1,
      aadhaar_or_id: UUID_2,
      vehicle_rc: UUID_3,
      vehicle_insurance: UUID_1,
      ambulance_permit: UUID_2,
    })
    expect(docs.driving_license).toBe(UUID_1)

    expect(
      driverKycDocumentMapSchema.safeParse({
        driving_license: UUID_1,
        aadhaar_or_id: UUID_2,
        vehicle_rc: UUID_3,
        vehicle_insurance: UUID_1,
      }).success,
    ).toBe(false)

    const appInput = submitDriverApplicationSchema.parse({
      profile: {
        full_name: "Rohan Deshmukh",
        phone: "9876543210",
        email: "ROHAN@EXAMPLE.COM",
      },
      city_id: UUID_1,
      ambulance_id: UUID_2,
      document_ids: docs,
      portrait_asset_id: UUID_3,
      ambulance_photo_id: UUID_1,
      rate_paise_per_km: 2200,
      facility_ids: [UUID_1, UUID_2, UUID_1],
    })
    expect(appInput.profile.phone).toBe("+919876543210")
    expect(appInput.profile.email).toBe("rohan@example.com")
    expect(appInput.facility_ids).toEqual([UUID_1, UUID_2])
  })

  it("requires rejection reasons in adminReviewDriverSchema and validates V2 eligibility schemas", () => {
    expect(
      adminReviewDriverSchema.safeParse({
        application_id: UUID_1,
        decisions: {
          application_decision: "rejected",
        },
      }).success,
    ).toBe(false)

    expect(
      adminReviewDriverSchema.safeParse({
        application_id: UUID_1,
        decisions: {
          application_decision: "rejected",
          documents: {
            vehicle_rc: { status: "rejected", reason: "Blurry registration text" },
          },
        },
      }).success,
    ).toBe(true)

    expect(
      setRequestAvailabilitySchema.parse({ enabled: false }),
    ).toEqual({ enabled: false })

    expect(
      driverV2EligibilitySchema.safeParse({
        rider_id: UUID_1,
        is_eligible_for_requests: false,
        is_currently_receiving_requests: false,
        requests_enabled: false,
        checks: {
          account_active: true,
          driver_approved: false,
          within_cash_dues_limit: true,
          kyc_documents_verified: true,
          portrait_approved: true,
          primary_ambulance_approved: true,
          ambulance_photo_approved: true,
          facilities_verified: true,
          service_city_approved: true,
          rate_configured: true,
          working_hours_configured: true,
          requests_enabled: false,
        },
        missing_or_unverified_documents: [],
        dues_summary: {
          unpaid_cash_rides_count: 0,
          max_unpaid_cash_rides: 5,
          commission_due_paise: 0,
          is_dues_blocked: false,
        },
        blocking_reasons: ["DRIVER_NOT_APPROVED", "REQUESTS_DISABLED"],
      }).success,
    ).toBe(true)
  })
})

describe("Phase 14 driver availability, calendar & capacity schemas", () => {
  it("validates weekly windows including overnight and adjacent ranges while rejecting overlaps", () => {
    expect(localTimeToMinutes("08:00")).toBe(480)
    expect(overnightWindowMinutes("22:00", "06:00")).toEqual({
      start_minute: 1320,
      end_minute: 1800,
    })

    // Adjacent ranges on same day + overnight Friday-to-Saturday + Saturday wrap to Sunday
    const valid = setDriverScheduleSchema.parse({
      revision: 1,
      weekly_windows: [
        { weekday: 1, start_minute: 480, end_minute: 720 },
        { weekday: 1, start_minute: 720, end_minute: 1080 },
        { weekday: 5, start_minute: 1320, end_minute: 1800 },
        { weekday: 6, start_minute: 1320, end_minute: 1800 },
      ],
    })
    expect(valid.weekly_windows).toHaveLength(4)

    // Overlapping same-day windows rejected
    expect(
      setDriverScheduleSchema.safeParse({
        revision: 1,
        weekly_windows: [
          { weekday: 1, start_minute: 480, end_minute: 780 },
          { weekday: 1, start_minute: 720, end_minute: 1080 },
        ],
      }).success,
    ).toBe(false)

    // Overnight Saturday wrap overlapping Sunday morning rejected
    expect(
      setDriverScheduleSchema.safeParse({
        revision: 1,
        weekly_windows: [
          { weekday: 6, start_minute: 1320, end_minute: 1800 },
          { weekday: 0, start_minute: 300, end_minute: 600 },
        ],
      }).success,
    ).toBe(false)

    // Invalid duration (> 24h or <= 0) rejected
    expect(
      weeklyAvailabilityWindowSchema.safeParse({
        weekday: 2,
        start_minute: 600,
        end_minute: 600,
      }).success,
    ).toBe(false)
    expect(
      weeklyAvailabilityWindowSchema.safeParse({
        weekday: 2,
        start_minute: 600,
        end_minute: 2100,
      }).success,
    ).toBe(false)
  })

  it("validates exception blocks, calendar queries, slot items, and duration/turnaround math", () => {
    expect(
      blockDriverAvailabilitySchema.safeParse({
        start_at: "2026-12-25T12:00:00+05:30",
        end_at: "2026-12-25T13:00:00+05:30",
        revision: 2,
        reason: "Vehicle maintenance",
      }).success,
    ).toBe(true)

    expect(
      blockDriverAvailabilitySchema.safeParse({
        start_at: "2026-12-25T13:00:00+05:30",
        end_at: "2026-12-25T13:00:00+05:30",
        revision: 2,
      }).success,
    ).toBe(false)

    expect(
      driverCalendarQuerySchema.safeParse({
        from: "2026-12-25T00:00:00+05:30",
        to: "2026-12-26T00:00:00+05:30",
      }).success,
    ).toBe(true)

    expect(
      availableSlotItemSchema.safeParse({
        start_at: "2026-12-25T08:00:00+05:30",
        expected_end_at: "2026-12-25T12:00:00+05:30",
        occupied_until: "2026-12-25T12:30:00+05:30",
        duration_minutes: 240,
        turnaround_minutes: 30,
      }).success,
    ).toBe(true)

    expect(
      previewDriverAvailableSlotsSchema.safeParse({
        distance_metres: 150_000,
        from_date: "2026-12-25",
        to_date: "2026-12-25",
      }).success,
    ).toBe(true)

    // 150 km @ 40 km/h = 225 min -> rounded to 240 min + 30 min turnaround = 270 min
    expect(computePlannedDurationMinutes(150_000)).toBe(240)
    expect(computeOccupiedMinutes(150_000)).toBe(270)
    // Short trip minimum 1 grid interval (30 min) + 30 min turnaround = 60 min
    expect(computePlannedDurationMinutes(1_000)).toBe(30)
    expect(computeOccupiedMinutes(1_000)).toBe(60)
  })
})
