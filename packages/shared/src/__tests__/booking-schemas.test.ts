import { describe, expect, it } from "vitest"
import {
  adminAssignRiderSchema,
  cancelBookingSchema,
  createBookingSchema,
  estimateAmbulanceFareSchema,
  fareEstimateResponseSchema,
  respondBookingOfferSchema,
} from "../schemas/booking"

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111"
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222"

describe("estimateAmbulanceFareSchema and fareEstimateResponseSchema", () => {
  it("validates pickup/destination coordinates and rejects out-of-range or extra fields", () => {
    expect(
      estimateAmbulanceFareSchema.parse({
        pickup: { lat: 24.8333, lng: 92.7789 },
        destination: { lat: 24.85, lng: 92.79 },
      }),
    ).toEqual({
      pickup: { lat: 24.8333, lng: 92.7789 },
      destination: { lat: 24.85, lng: 92.79 },
    })

    expect(
      estimateAmbulanceFareSchema.safeParse({
        pickup: { lat: 95, lng: 92.7789 },
        destination: { lat: 24.85, lng: 92.79 },
      }).success,
    ).toBe(false)

    expect(
      estimateAmbulanceFareSchema.safeParse({
        pickup: { lat: 24.8333, lng: 92.7789 },
        destination: { lat: 24.85, lng: 92.79 },
        extra: true,
      }).success,
    ).toBe(false)
  })

  it("validates fare estimate response structure and bounds", () => {
    expect(
      fareEstimateResponseSchema.safeParse({
        estimated_distance_meters: 5200,
        estimated_fare_paise: 5200,
        per_km_rate_paise: 1000,
        base_fare_paise: 0,
        minimum_fare_paise: 0,
        road_distance_multiplier: 1.0,
        commission_rate_bps: 200,
        emergency_phone: "+910000000000",
      }).success,
    ).toBe(true)

    expect(
      fareEstimateResponseSchema.safeParse({
        estimated_distance_meters: 5200,
        estimated_fare_paise: -100,
        per_km_rate_paise: 1000,
        base_fare_paise: 0,
        minimum_fare_paise: 0,
        road_distance_multiplier: 1.0,
        commission_rate_bps: 6000,
        emergency_phone: "+910000000000",
      }).success,
    ).toBe(false)
  })
})

describe("createBookingSchema", () => {
  it("applies default payment_method, trims strings, and normalizes patient_phone", () => {
    const parsed = createBookingSchema.parse({
      pickup: { lat: 24.8333, lng: 92.7789 },
      pickup_address: "  Silchar Medical College Road  ",
      pickup_landmark: "   ",
      destination: { lat: 24.86, lng: 92.79 },
      destination_address: "  Civil Hospital, Silchar ",
      patient_name: "  Ajoy Das ",
      patient_phone: "98765 43210",
      emergency_notes: "",
    })

    expect(parsed).toEqual({
      pickup: { lat: 24.8333, lng: 92.7789 },
      pickup_address: "Silchar Medical College Road",
      pickup_landmark: null,
      destination: { lat: 24.86, lng: 92.79 },
      destination_address: "Civil Hospital, Silchar",
      payment_method: "cash",
      patient_name: "Ajoy Das",
      patient_phone: "+919876543210",
      emergency_notes: null,
    })
  })

  it("supports online payment_method and rejects invalid addresses, phones, or extra keys", () => {
    const online = createBookingSchema.parse({
      pickup: { lat: 24.8333, lng: 92.7789 },
      pickup_address: "Tarapur, Silchar",
      destination: { lat: 24.85, lng: 92.79 },
      destination_address: "Ambicapatty, Silchar",
      payment_method: "online",
      patient_phone: "   ",
    })
    expect(online.payment_method).toBe("online")
    expect(online.patient_phone).toBeNull()

    expect(
      createBookingSchema.safeParse({
        pickup: { lat: 24.8333, lng: 92.7789 },
        pickup_address: "AB",
        destination: { lat: 24.85, lng: 92.79 },
        destination_address: "Ambicapatty",
      }).success,
    ).toBe(false)

    expect(
      createBookingSchema.safeParse({
        pickup: { lat: 24.8333, lng: 92.7789 },
        pickup_address: "Tarapur, Silchar",
        destination: { lat: 24.85, lng: 92.79 },
        destination_address: "Ambicapatty, Silchar",
        patient_phone: "12345",
      }).success,
    ).toBe(false)

    expect(
      createBookingSchema.safeParse({
        pickup: { lat: 24.8333, lng: 92.7789 },
        pickup_address: "Tarapur, Silchar",
        destination: { lat: 24.85, lng: 92.79 },
        destination_address: "Ambicapatty, Silchar",
        user_id: VALID_UUID_1,
      }).success,
    ).toBe(false)
  })
})

describe("respondBookingOfferSchema, cancelBookingSchema, and adminAssignRiderSchema", () => {
  it("validates offer response payloads", () => {
    expect(
      respondBookingOfferSchema.parse({
        offer_id: VALID_UUID_1,
        action: "accept",
      }),
    ).toEqual({
      offer_id: VALID_UUID_1,
      action: "accept",
    })

    expect(
      respondBookingOfferSchema.parse({
        offer_id: VALID_UUID_1,
        action: "reject",
        reason: "  Vehicle breakdown  ",
      }),
    ).toEqual({
      offer_id: VALID_UUID_1,
      action: "reject",
      reason: "Vehicle breakdown",
    })

    expect(
      respondBookingOfferSchema.safeParse({
        offer_id: "invalid",
        action: "accept",
      }).success,
    ).toBe(false)

    expect(
      respondBookingOfferSchema.safeParse({
        offer_id: VALID_UUID_1,
        action: "expire",
      }).success,
    ).toBe(false)
  })

  it("validates cancelBookingSchema", () => {
    expect(cancelBookingSchema.parse({ booking_id: VALID_UUID_1 })).toEqual({
      booking_id: VALID_UUID_1,
    })

    expect(
      cancelBookingSchema.parse({
        booking_id: VALID_UUID_1,
        reason: "   ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      reason: null,
    })

    expect(
      cancelBookingSchema.safeParse({ booking_id: "bad-uuid" }).success,
    ).toBe(false)
  })

  it("validates adminAssignRiderSchema and enforces min 3-char reason", () => {
    expect(
      adminAssignRiderSchema.parse({
        booking_id: VALID_UUID_1,
        rider_id: VALID_UUID_2,
        reason: "  No auto riders responded  ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      rider_id: VALID_UUID_2,
      reason: "No auto riders responded",
    })

    expect(
      adminAssignRiderSchema.safeParse({
        booking_id: VALID_UUID_1,
        rider_id: VALID_UUID_2,
        reason: "ab",
      }).success,
    ).toBe(false)

    expect(
      adminAssignRiderSchema.safeParse({
        booking_id: VALID_UUID_1,
        rider_id: VALID_UUID_2,
        reason: "   ",
      }).success,
    ).toBe(false)
  })
})
