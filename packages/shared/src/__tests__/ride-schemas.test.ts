import { describe, expect, it } from "vitest"
import {
  getActiveRideTrackingSchema,
  getMyRideHistorySchema,
  RIDE_TRANSITION_STATUSES,
  updateRideStatusSchema,
  upsertRiderLocationSchema,
} from "../schemas/ride"

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111"

describe("upsertRiderLocationSchema", () => {
  it("validates coordinates and optional telemetry fields", () => {
    expect(
      upsertRiderLocationSchema.parse({
        lat: 24.8333,
        lng: 92.7789,
        heading: 90,
        speed_mps: 8.5,
        accuracy_meters: 10,
      }),
    ).toEqual({
      lat: 24.8333,
      lng: 92.7789,
      heading: 90,
      speed_mps: 8.5,
      accuracy_meters: 10,
    })

    expect(
      upsertRiderLocationSchema.parse({
        lat: 24.8333,
        lng: 92.7789,
        heading: null,
        speed_mps: null,
        accuracy_meters: null,
      }),
    ).toEqual({
      lat: 24.8333,
      lng: 92.7789,
      heading: null,
      speed_mps: null,
      accuracy_meters: null,
    })
  })

  it("rejects out-of-range coordinates, invalid telemetry, and extra fields", () => {
    expect(
      upsertRiderLocationSchema.safeParse({ lat: 95, lng: 92.7789 }).success,
    ).toBe(false)
    expect(
      upsertRiderLocationSchema.safeParse({ lat: 24.8333, lng: -181 }).success,
    ).toBe(false)
    expect(
      upsertRiderLocationSchema.safeParse({
        lat: 24.8333,
        lng: 92.7789,
        heading: 361,
      }).success,
    ).toBe(false)
    expect(
      upsertRiderLocationSchema.safeParse({
        lat: 24.8333,
        lng: 92.7789,
        speed_mps: -1,
      }).success,
    ).toBe(false)
    expect(
      upsertRiderLocationSchema.safeParse({
        lat: 24.8333,
        lng: 92.7789,
        accuracy_meters: -0.5,
      }).success,
    ).toBe(false)
    expect(
      upsertRiderLocationSchema.safeParse({
        lat: 24.8333,
        lng: 92.7789,
        rider_id: VALID_UUID_1,
      }).success,
    ).toBe(false)
  })
})

describe("updateRideStatusSchema", () => {
  it("exports sequential ride transition statuses", () => {
    expect(RIDE_TRANSITION_STATUSES).toEqual([
      "arrived_at_pickup",
      "in_progress",
      "completed",
    ])
  })

  it("accepts intermediate transitions without fare and completed transition with fare", () => {
    expect(
      updateRideStatusSchema.parse({
        booking_id: VALID_UUID_1,
        next_status: "arrived_at_pickup",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      next_status: "arrived_at_pickup",
    })

    expect(
      updateRideStatusSchema.parse({
        booking_id: VALID_UUID_1,
        next_status: "in_progress",
        rider_reported_fare_paise: null,
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      next_status: "in_progress",
      rider_reported_fare_paise: null,
    })

    expect(
      updateRideStatusSchema.parse({
        booking_id: VALID_UUID_1,
        next_status: "completed",
        rider_reported_fare_paise: 10000,
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      next_status: "completed",
      rider_reported_fare_paise: 10000,
    })
  })

  it("rejects rider_reported_fare_paise on non-completed transitions and invalid inputs", () => {
    const arrivedWithFare = updateRideStatusSchema.safeParse({
      booking_id: VALID_UUID_1,
      next_status: "arrived_at_pickup",
      rider_reported_fare_paise: 5000,
    })
    expect(arrivedWithFare.success).toBe(false)

    const inProgressWithFare = updateRideStatusSchema.safeParse({
      booking_id: VALID_UUID_1,
      next_status: "in_progress",
      rider_reported_fare_paise: 0,
    })
    expect(inProgressWithFare.success).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: VALID_UUID_1,
        next_status: "accepted",
      }).success,
    ).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: VALID_UUID_1,
        next_status: "completed",
        rider_reported_fare_paise: -100,
      }).success,
    ).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: VALID_UUID_1,
        next_status: "completed",
        rider_reported_fare_paise: 100.5,
      }).success,
    ).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: VALID_UUID_1,
        next_status: "completed",
        rider_reported_fare_paise: 2_147_483_648,
      }).success,
    ).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: "invalid-uuid",
        next_status: "completed",
      }).success,
    ).toBe(false)

    expect(
      updateRideStatusSchema.safeParse({
        booking_id: VALID_UUID_1,
        next_status: "completed",
        extra: true,
      }).success,
    ).toBe(false)
  })
})

describe("getActiveRideTrackingSchema and getMyRideHistorySchema", () => {
  it("validates getActiveRideTrackingSchema", () => {
    expect(
      getActiveRideTrackingSchema.parse({ booking_id: VALID_UUID_1 }),
    ).toEqual({ booking_id: VALID_UUID_1 })

    expect(
      getActiveRideTrackingSchema.safeParse({ booking_id: "bad" }).success,
    ).toBe(false)
    expect(
      getActiveRideTrackingSchema.safeParse({
        booking_id: VALID_UUID_1,
        extra: 1,
      }).success,
    ).toBe(false)
  })

  it("validates getMyRideHistorySchema defaults and bounds", () => {
    expect(getMyRideHistorySchema.parse({})).toEqual({
      mode: "user",
      page: 1,
      page_size: 20,
    })

    expect(
      getMyRideHistorySchema.parse({
        mode: "rider",
        status: "completed",
        page: "2",
        page_size: "50",
      }),
    ).toEqual({
      mode: "rider",
      status: "completed",
      page: 2,
      page_size: 50,
    })

    expect(
      getMyRideHistorySchema.safeParse({ mode: "admin" }).success,
    ).toBe(false)
    expect(getMyRideHistorySchema.safeParse({ page: 0 }).success).toBe(false)
    expect(getMyRideHistorySchema.safeParse({ page_size: 101 }).success).toBe(
      false,
    )
    expect(getMyRideHistorySchema.safeParse({ status: "unknown" }).success).toBe(
      false,
    )
  })
})
