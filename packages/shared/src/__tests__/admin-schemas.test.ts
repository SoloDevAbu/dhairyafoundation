import { describe, expect, it } from "vitest"
import {
  ADMIN_BOOKING_SORT_FIELDS,
  ADMIN_FINANCIAL_RECORD_TYPES,
  ADMIN_OPERATIONS_QUEUE_TYPES,
  ADMIN_RIDER_SORT_FIELDS,
  adminDashboardStatsQuerySchema,
  adminListBookingsSchema,
  adminListFinancialRecordsSchema,
  adminListOperationsQueueSchema,
  adminListRequestsSchema,
  adminListRidersSchema,
  adminManageFacilitySchema,
  adminManageServiceCitySchema,
  adminRecordNoShowSchema,
  adminUpdateServiceSettingsSchema,
  adminV2FunnelMetricsQuerySchema,
} from "../schemas/admin"
import { adminUpdateComplaintSchema } from "../schemas/fare-feedback"

const VALID_UUID = "11111111-1111-4111-8111-111111111111"

describe("adminDashboardStatsQuerySchema", () => {
  it("accepts empty query and valid date ranges up to 366 days", () => {
    expect(adminDashboardStatsQuerySchema.parse({})).toEqual({})

    const parsed = adminDashboardStatsQuerySchema.parse({
      from_date: "2026-01-01T00:00:00.000Z",
      to_date: "2026-12-31T00:00:00.000Z",
    })
    expect(parsed.from_date).toBe("2026-01-01T00:00:00.000Z")
    expect(parsed.to_date).toBe("2026-12-31T00:00:00.000Z")
  })

  it("rejects inverted date ranges, >366 day ranges, bad timestamps, and extra keys", () => {
    expect(
      adminDashboardStatsQuerySchema.safeParse({
        from_date: "2026-12-10T00:00:00Z",
        to_date: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false)

    expect(
      adminDashboardStatsQuerySchema.safeParse({
        from_date: "2025-01-01T00:00:00Z",
        to_date: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false)

    expect(
      adminDashboardStatsQuerySchema.safeParse({
        from_date: "not-a-date",
      }).success,
    ).toBe(false)

    expect(
      adminDashboardStatsQuerySchema.safeParse({
        unexpected: true,
      }).success,
    ).toBe(false)
  })
})

describe("adminUpdateServiceSettingsSchema", () => {
  it("validates partial updates, normalizes PAN & nullable 80G registration, and accepts full valid payload", () => {
    const partial = adminUpdateServiceSettingsSchema.parse({
      per_km_rate_paise: 1500,
      commission_rate_bps: 300,
      max_unpaid_cash_rides: 4,
      ngo_pan: " abcde1234f ",
      ngo_80g_registration_number: "  ",
      donation_preset_amounts_paise: [25000, 50000, 100000],
      auto_broadcast_blood_requests: false,
    })

    expect(partial.per_km_rate_paise).toBe(1500)
    expect(partial.commission_rate_bps).toBe(300)
    expect(partial.max_unpaid_cash_rides).toBe(4)
    expect(partial.ngo_pan).toBe("ABCDE1234F")
    expect(partial.ngo_80g_registration_number).toBeNull()
    expect(partial.donation_preset_amounts_paise).toEqual([25000, 50000, 100000])
    expect(partial.auto_broadcast_blood_requests).toBe(false)

    const full = adminUpdateServiceSettingsSchema.parse({
      city_name: "Silchar",
      service_radius_meters: 30000,
      initial_matching_radius_meters: 5000,
      max_matching_radius_meters: 20000,
      offer_batch_size: 4,
      max_offer_waves: 4,
      offer_timeout_seconds: 60,
      location_stale_seconds: 90,
      idle_location_interval_seconds: 25,
      active_ride_location_interval_seconds: 10,
      emergency_phone: "+919876543210",
      commission_rate_bps: 250,
      max_unpaid_cash_rides: 6,
      per_km_rate_paise: 1200,
      base_fare_paise: 5000,
      minimum_fare_paise: 10000,
      road_distance_multiplier: 1.25,
      donation_preset_amounts_paise: [50000, 100000],
      ngo_80g_registration_number: "80G/2026/1234",
      ngo_pan: null,
      auto_broadcast_blood_requests: true,
      intake_mode: "paused",
      calendar_timezone: "Asia/Kolkata",
      calendar_horizon_days: 30,
      slot_grid_minutes: 30,
      turnaround_minutes: 30,
      planning_speed_kmh: 40,
      earliest_pickup_departure_minutes: 60,
      request_expiry_seconds: 900,
      request_rate_limit_max: 10,
      request_rate_limit_window_seconds: 600,
    })
    expect(full.city_name).toBe("Silchar")
    expect(full.ngo_pan).toBeNull()
    expect(full.intake_mode).toBe("paused")
    expect(full.slot_grid_minutes).toBe(30)
    expect(full.request_expiry_seconds).toBe(900)
    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        request_expiry_seconds: 30,
      }).success,
    ).toBe(false)
    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        request_rate_limit_max: 0,
      }).success,
    ).toBe(false)
    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        slot_grid_minutes: 25,
      }).success,
    ).toBe(false)
    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        planning_speed_kmh: 0,
      }).success,
    ).toBe(false)
  })

  it("rejects empty objects, unknown keys, out-of-range values, bad PAN/phone, and cross-field violations", () => {
    expect(adminUpdateServiceSettingsSchema.safeParse({}).success).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        intake_mode: "hybrid",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        per_km_rate_paise: 1200,
        unknown_setting: 42,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        commission_rate_bps: 5001,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        max_unpaid_cash_rides: 0,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        road_distance_multiplier: 3.5,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        ngo_pan: "INVALID123",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        emergency_phone: "9876543210",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        donation_preset_amounts_paise: [],
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        donation_preset_amounts_paise: [50],
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        initial_matching_radius_meters: 15000,
        max_matching_radius_meters: 10000,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        max_matching_radius_meters: 30000,
        service_radius_meters: 25000,
      }).success,
    ).toBe(false)

    expect(
      adminUpdateServiceSettingsSchema.safeParse({
        active_ride_location_interval_seconds: 30,
        idle_location_interval_seconds: 15,
      }).success,
    ).toBe(false)
  })
})

describe("adminListRidersSchema", () => {
  it("applies defaults and allows all documented sort fields", () => {
    const defaults = adminListRidersSchema.parse({})
    expect(defaults).toEqual({
      sort_by: "created_at",
      sort_dir: "desc",
      page: 1,
      page_size: 20,
    })

    for (const sortBy of ADMIN_RIDER_SORT_FIELDS) {
      const parsed = adminListRidersSchema.parse({
        approval_status: "approved",
        is_online: true,
        is_dues_blocked: false,
        search: "  AS-11-AB-1234  ",
        sort_by: sortBy,
        sort_dir: "asc",
        page: "2",
        page_size: "50",
      })
      expect(parsed.sort_by).toBe(sortBy)
      expect(parsed.search).toBe("AS-11-AB-1234")
      expect(parsed.page).toBe(2)
      expect(parsed.page_size).toBe(50)
    }
  })

  it("rejects SQL-injection sort_by strings, invalid sort_dir, and invalid pagination bounds", () => {
    expect(
      adminListRidersSchema.safeParse({
        sort_by: "created_at; DROP TABLE bookings;--",
      }).success,
    ).toBe(false)

    expect(
      adminListRidersSchema.safeParse({
        sort_dir: "random",
      }).success,
    ).toBe(false)

    expect(
      adminListRidersSchema.safeParse({
        page: 0,
      }).success,
    ).toBe(false)

    expect(
      adminListRidersSchema.safeParse({
        page_size: 101,
      }).success,
    ).toBe(false)
  })
})

describe("adminListBookingsSchema", () => {
  it("validates filters and allowlisted sort fields", () => {
    for (const sortBy of ADMIN_BOOKING_SORT_FIELDS) {
      const parsed = adminListBookingsSchema.parse({
        status: "completed",
        payment_method: "online",
        fare_dispute_status: "flagged",
        only_fare_mismatch: true,
        from_date: "2026-12-01T00:00:00Z",
        to_date: "2026-12-14T00:00:00Z",
        search: "DF-2026",
        sort_by: sortBy,
      })
      expect(parsed.sort_by).toBe(sortBy)
      expect(parsed.only_fare_mismatch).toBe(true)
    }
  })

  it("rejects unknown sort_by and inverted date ranges", () => {
    expect(
      adminListBookingsSchema.safeParse({
        sort_by: "user_id",
      }).success,
    ).toBe(false)

    expect(
      adminListBookingsSchema.safeParse({
        from_date: "2026-12-14T00:00:00Z",
        to_date: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false)
  })
})

describe("adminListFinancialRecordsSchema", () => {
  it("accepts all 4 financial record types and valid optional filters", () => {
    for (const recordType of ADMIN_FINANCIAL_RECORD_TYPES) {
      const parsed = adminListFinancialRecordsSchema.parse({
        record_type: recordType,
        status: " CAPTURED ",
        rider_id: VALID_UUID,
        requires_80g: true,
        sort_dir: "asc",
        page: 1,
        page_size: 25,
      })
      expect(parsed.record_type).toBe(recordType)
      expect(parsed.status).toBe("captured")
      expect(parsed.rider_id).toBe(VALID_UUID)
    }
  })

  it("rejects invalid record_type, bad UUID, and inverted dates", () => {
    expect(
      adminListFinancialRecordsSchema.safeParse({
        record_type: "unknown_table",
      }).success,
    ).toBe(false)

    expect(
      adminListFinancialRecordsSchema.safeParse({
        record_type: "donations",
        rider_id: "not-a-uuid",
      }).success,
    ).toBe(false)

    expect(
      adminListFinancialRecordsSchema.safeParse({
        record_type: "donations",
        from_date: "2026-12-15T00:00:00Z",
        to_date: "2026-12-10T00:00:00Z",
      }).success,
    ).toBe(false)
  })
})

describe("adminListOperationsQueueSchema", () => {
  it("accepts all 5 queue types and blood_group filter", () => {
    for (const queueType of ADMIN_OPERATIONS_QUEUE_TYPES) {
      const parsed = adminListOperationsQueueSchema.parse({
        queue_type: queueType,
        status: "OPEN",
        blood_group: "O+",
      })
      expect(parsed.queue_type).toBe(queueType)
      expect(parsed.status).toBe("open")
      expect(parsed.blood_group).toBe("O+")
    }
  })

  it("rejects unknown queue_type, invalid blood_group, and inverted dates", () => {
    expect(
      adminListOperationsQueueSchema.safeParse({
        queue_type: "users",
      }).success,
    ).toBe(false)

    expect(
      adminListOperationsQueueSchema.safeParse({
        queue_type: "blood_requests",
        blood_group: "X+",
      }).success,
    ).toBe(false)

    expect(
      adminListOperationsQueueSchema.safeParse({
        queue_type: "audit_logs",
        from_date: "2026-12-15T00:00:00Z",
        to_date: "2026-12-10T00:00:00Z",
      }).success,
    ).toBe(false)
  })
})

describe("Phase 19 admin V2 schemas", () => {
  it("validates adminManageServiceCitySchema for create, update & closed GeoJSON boundaries", () => {
    const created = adminManageServiceCitySchema.parse({
      code: " Nashik ",
      label: "Nashik",
      boundary_geojson: {
        type: "Polygon",
        coordinates: [
          [
            [73.7, 19.9],
            [73.9, 19.9],
            [73.9, 20.1],
            [73.7, 20.1],
            [73.7, 19.9],
          ],
        ],
      },
    })
    expect(created.code).toBe("nashik")
    expect(created.label).toBe("Nashik")

    const updated = adminManageServiceCitySchema.parse({
      city_id: VALID_UUID,
      is_active: false,
    })
    expect(updated.is_active).toBe(false)

    // Unclosed polygon ring rejected
    expect(
      adminManageServiceCitySchema.safeParse({
        code: "nashik",
        label: "Nashik",
        boundary_geojson: {
          type: "Polygon",
          coordinates: [
            [
              [73.7, 19.9],
              [73.9, 19.9],
              [73.9, 20.1],
              [73.7, 20.1],
            ],
          ],
        },
      }).success,
    ).toBe(false)

    // Empty update rejected
    expect(
      adminManageServiceCitySchema.safeParse({
        city_id: VALID_UUID,
      }).success,
    ).toBe(false)
  })

  it("validates adminManageFacilitySchema for create and update", () => {
    const created = adminManageFacilitySchema.parse({
      code: " Neonatal_Care ",
      label: "Neonatal Care",
    })
    expect(created.code).toBe("neonatal_care")

    expect(
      adminManageFacilitySchema.safeParse({
        facility_id: VALID_UUID,
        is_active: false,
      }).success,
    ).toBe(true)

    expect(
      adminManageFacilitySchema.safeParse({
        facility_id: VALID_UUID,
      }).success,
    ).toBe(false)
  })

  it("validates adminListRequestsSchema, extended adminListBookingsSchema & adminListRidersSchema", () => {
    const reqList = adminListRequestsSchema.parse({
      city_id: VALID_UUID,
      status: "collecting",
      date: "2026-12-24",
    })
    expect(reqList.date).toBe("2026-12-24")
    expect(reqList.page).toBe(1)

    const v2Bookings = adminListBookingsSchema.parse({
      status: "driver_en_route",
      city_id: VALID_UUID,
      rider_id: VALID_UUID,
      date: "2026-12-24",
      sort_by: "scheduled_start_at",
    })
    expect(v2Bookings.status).toBe("driver_en_route")
    expect(v2Bookings.sort_by).toBe("scheduled_start_at")

    const v2Riders = adminListRidersSchema.parse({
      city_id: VALID_UUID,
      requests_enabled: true,
    })
    expect(v2Riders.city_id).toBe(VALID_UUID)
    expect(v2Riders.requests_enabled).toBe(true)
  })

  it("validates adminRecordNoShowSchema, adminUpdateComplaintSchema & adminV2FunnelMetricsQuerySchema", () => {
    const noShow = adminRecordNoShowSchema.parse({
      booking_id: VALID_UUID,
      evidence: {
        contact_attempts: [
          {
            channel: "phone",
            outcome: "No answer after 3 rings",
            attempted_at: "2026-12-24T10:05:00+05:30",
          },
        ],
        notes: "Patient unreachable for 15 minutes at pickup point.",
      },
      idempotency_key: VALID_UUID,
    })
    expect(noShow.evidence.contact_attempts).toHaveLength(1)

    expect(
      adminRecordNoShowSchema.safeParse({
        booking_id: VALID_UUID,
        evidence: {
          contact_attempts: [],
          notes: "No contact attempts",
        },
      }).success,
    ).toBe(false)

    expect(
      adminUpdateComplaintSchema.parse({
        complaint_id: VALID_UUID,
        status: "in_review",
        assigned_to: VALID_UUID,
      }).assigned_to,
    ).toBe(VALID_UUID)

    expect(
      adminV2FunnelMetricsQuerySchema.parse({
        from_date: "2026-12-01",
        to_date: "2026-12-24",
        city_id: VALID_UUID,
      }).from_date,
    ).toBe("2026-12-01")

    expect(
      adminV2FunnelMetricsQuerySchema.safeParse({
        from_date: "2026-12-24",
        to_date: "2026-12-01",
      }).success,
    ).toBe(false)
  })
})
