import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  BOOKING_STATUSES,
  OFFER_STATUSES,
  V2_BOOKING_STATUSES,
  V2_REQUEST_STATUSES,
  V2_RESPONSE_STATUSES,
  canTransitionBookingStatus,
  canTransitionV2Request,
  canTransitionV2Response,
} from "../constants/domain"
import {
  acceptV2RequestSchema,
  bookingTransitionSchema,
  cancelAmbulanceRequestSchema,
  cancelV2BookingSchema,
  confirmSelectedBookingSchema,
  createAmbulanceRequestSchema,
  decodeBookingRecord,
  decodeLegacyBookingStatus,
  decodeLegacyOfferStatus,
  deliverBookingNotificationsSchema,
  getAmbulanceProfileQuerySchema,
  getAvailableSlotsSchema,
  getLiveLocationSchema,
  getRequestResponsesQuerySchema,
  intakeModeSchema,
  listIncomingRequestsQuerySchema,
  myBookingsQuerySchema,
  myRequestsQuerySchema,
  rejectV2RequestSchema,
  rescheduleV2BookingSchema,
  startPickupSchema,
  v2AmbulanceProfileSchema,
  v2AmbulanceRequestRecordSchema,
  v2AvailableSlotSchema,
  v2AvailableSlotsResultSchema,
  v2BookingConfirmationResultSchema,
  v2ComparisonCardSchema,
  v2IncomingRequestItemSchema,
  v2LiveLocationResultSchema,
  v2RequestResponsesResultSchema,
  v2RequestTransitionSchema,
  v2RescheduleResultSchema,
  v2ResponseTransitionSchema,
  v2UpdateRideStatusSchema,
  withdrawV2ResponseSchema,
} from "../schemas/booking-v2"

const UUID_1 = "11111111-1111-4111-8111-111111111111"
const UUID_2 = "22222222-2222-4222-8222-222222222222"
const UUID_3 = "33333333-3333-4333-8333-333333333333"
const UUID_4 = "44444444-4444-4444-8444-444444444444"
const UUID_5 = "55555555-5555-4555-8555-555555555555"

describe("Phase 11.3 versioned contracts & legacy decoding", () => {
  it("deserializes every legacy booking and offer status and rejects unknown statuses", () => {
    for (const status of BOOKING_STATUSES) {
      expect(decodeLegacyBookingStatus(status)).toBe(status)
    }
    for (const offerStatus of OFFER_STATUSES) {
      expect(decodeLegacyOfferStatus(offerStatus)).toBe(offerStatus)
    }

    expect(() => decodeLegacyBookingStatus("driver_en_route")).toThrow()
    expect(() => decodeLegacyBookingStatus("confirmed")).toThrow()
    expect(() => decodeLegacyOfferStatus("withdrawn")).toThrow()
  })

  it("decodes raw legacy booking rows and V2 booking rows into a disjoint union while rejecting cross-model mixing", () => {
    const legacyRow = {
      id: UUID_1,
      booking_code: "DF-20261214-ABC123",
      user_id: UUID_2,
      assigned_rider_id: UUID_3,
      dispatch_mode: "auto",
      status: "in_progress",
      payment_method: "cash",
      ride_payment_status: null,
      estimated_distance_meters: 4200,
      estimated_fare_paise: 10000,
      agreed_fare_paise: 10000,
      commission_rate_bps_snapshot: 200,
      commission_amount_paise: 200,
      commission_settled: false,
      created_at: "2026-12-14T10:00:00.000Z",
      updated_at: "2026-12-14T10:05:00.000Z",
    }

    const decodedLegacy = decodeBookingRecord(legacyRow)
    expect(decodedLegacy.contract_version).toBe("legacy")
    expect(decodedLegacy.status).toBe("in_progress")

    const v2Row = {
      contract_version: "v2" as const,
      id: UUID_1,
      booking_code: "DF-20261224-XYZ789",
      user_id: UUID_2,
      assigned_rider_id: UUID_3,
      request_id: UUID_4,
      selected_response_id: UUID_5,
      ambulance_id: "66666666-6666-4666-8666-666666666666",
      dispatch_mode: "user_selected" as const,
      status: "confirmed" as const,
      payment_method: "online" as const,
      ride_payment_status: null,
      scheduled_start_at: "2026-12-25T10:00:00+05:30",
      expected_end_at: "2026-12-25T11:15:00+05:30",
      schedule_revision: 1,
      estimated_distance_meters: 12000,
      estimated_fare_paise: 24000,
      agreed_fare_paise: 24000,
      commission_rate_bps_snapshot: 200,
      commission_amount_paise: 480,
      commission_settled: false,
      created_at: "2026-12-24T08:00:00.000Z",
      updated_at: "2026-12-24T08:05:00.000Z",
    }

    const decodedV2 = decodeBookingRecord(v2Row)
    expect(decodedV2.contract_version).toBe("v2")
    if (decodedV2.contract_version === "v2") {
      expect(decodedV2.dispatch_mode).toBe("user_selected")
      expect(decodedV2.status).toBe("confirmed")
    }

    // Cross-model mixing must fail
    expect(() =>
      decodeBookingRecord({
        ...legacyRow,
        status: "driver_en_route",
      }),
    ).toThrow()

    expect(() =>
      decodeBookingRecord({
        ...v2Row,
        status: "cancelled_by_user",
      }),
    ).toThrow()

    expect(() =>
      decodeBookingRecord({
        ...legacyRow,
        request_id: UUID_4,
      }),
    ).toThrow()
  })

  it("enforces V2 request, response, and booking state machines and rejects invalid cross-state transitions", () => {
    expect(canTransitionV2Request("created", "broadcasting")).toBe(true)
    expect(canTransitionV2Request("broadcasting", "collecting")).toBe(true)
    expect(canTransitionV2Request("collecting", "confirmed")).toBe(true)
    expect(canTransitionV2Request("confirmed", "cancelled")).toBe(false)
    expect(canTransitionV2Request("collecting", "in_progress")).toBe(false)

    expect(
      v2RequestTransitionSchema.safeParse({
        from: "collecting",
        to: "expired",
      }).success,
    ).toBe(true)
    expect(
      v2RequestTransitionSchema.safeParse({
        from: "expired",
        to: "collecting",
      }).success,
    ).toBe(false)

    expect(canTransitionV2Response("pending", "accepted")).toBe(true)
    expect(canTransitionV2Response("accepted", "withdrawn")).toBe(true)
    expect(canTransitionV2Response("accepted", "selected")).toBe(true)
    expect(canTransitionV2Response("rejected", "accepted")).toBe(false)
    expect(
      v2ResponseTransitionSchema.safeParse({
        from: "withdrawn",
        to: "selected",
      }).success,
    ).toBe(false)

    // V2 booking transitions
    expect(canTransitionBookingStatus("v2", "confirmed", "driver_en_route")).toBe(
      true,
    )
    expect(
      canTransitionBookingStatus("v2", "driver_en_route", "arrived_at_pickup"),
    ).toBe(true)
    expect(
      canTransitionBookingStatus("v2", "arrived_at_pickup", "no_show"),
    ).toBe(true)
    expect(canTransitionBookingStatus("v2", "in_progress", "cancelled")).toBe(
      false,
    )
    expect(canTransitionBookingStatus("v2", "confirmed", "completed")).toBe(
      false,
    )

    // Cross-model transitions fail cleanly
    expect(canTransitionBookingStatus("v2", "offering", "accepted")).toBe(
      false,
    )
    expect(canTransitionBookingStatus("legacy", "confirmed", "driver_en_route")).toBe(
      false,
    )
    expect(
      bookingTransitionSchema.safeParse({
        model: "v2",
        from: "accepted",
        to: "arrived_at_pickup",
      }).success,
    ).toBe(false)
    expect(
      bookingTransitionSchema.safeParse({
        model: "legacy",
        from: "accepted",
        to: "arrived_at_pickup",
      }).success,
    ).toBe(true)

    expect(V2_REQUEST_STATUSES).toHaveLength(7)
    expect(V2_RESPONSE_STATUSES).toHaveLength(7)
    expect(V2_BOOKING_STATUSES).toHaveLength(7)
  })

  it("validates disjoint V2 request, response, comparison, scheduling, and ride transition schemas", () => {
    expect(intakeModeSchema.parse("legacy")).toBe("legacy")
    expect(intakeModeSchema.parse("paused")).toBe("paused")
    expect(intakeModeSchema.parse("v2")).toBe("v2")

    const reqInput = createAmbulanceRequestSchema.parse({
      pickup: { lat: 18.5204, lng: 73.8567, address: "Shivajinagar, Pune" },
      destination: { lat: 19.076, lng: 72.8777, address: "KEM Hospital, Mumbai" },
      idempotency_key: UUID_1,
    })
    expect(reqInput.pickup.address).toBe("Shivajinagar, Pune")

    expect(
      cancelAmbulanceRequestSchema.parse({
        request_id: UUID_1,
        reason: "  User found transport  ",
        idempotency_key: UUID_2,
      }),
    ).toEqual({
      request_id: UUID_1,
      reason: "User found transport",
      idempotency_key: UUID_2,
    })

    expect(
      listIncomingRequestsQuerySchema.parse({
        status: "pending",
        page: "2",
        page_size: "10",
      }),
    ).toEqual({
      status: "pending",
      page: 2,
      page_size: 10,
    })

    expect(
      myRequestsQuerySchema.parse({
        status: "collecting",
      }),
    ).toEqual({
      status: "collecting",
      page: 1,
      page_size: 20,
    })

    expect(
      deliverBookingNotificationsSchema.parse({
        batch_size: 25,
        request_id: UUID_1,
      }),
    ).toEqual({
      batch_size: 25,
      request_id: UUID_1,
    })

    const reqRecord = v2AmbulanceRequestRecordSchema.parse({
      contract_version: "v2",
      id: UUID_1,
      user_id: UUID_2,
      city_id: UUID_3,
      pickup_lat: 18.5204,
      pickup_lng: 73.8567,
      pickup_address: "Shivajinagar, Pune",
      pickup_coarse_label: "Pune",
      destination_lat: 19.076,
      destination_lng: 72.8777,
      destination_address: "KEM Hospital, Mumbai",
      destination_coarse_label: "Mumbai",
      distance_metres: 148500,
      status: "collecting",
      expires_at: "2026-12-24T12:15:00+05:30",
      created_at: "2026-12-24T12:00:00+05:30",
      updated_at: "2026-12-24T12:00:00+05:30",
    })
    expect(reqRecord.status).toBe("collecting")

    const inboxItem = v2IncomingRequestItemSchema.parse({
      recipient_id: UUID_1,
      request_id: UUID_2,
      pickup_coarse_label: "Pune",
      destination_coarse_label: "Mumbai",
      distance_metres: 150000,
      rate_paise_per_km: 2000,
      estimated_fare_paise: 300000,
      expires_at: "2026-12-24T12:15:00+05:30",
      response_status: "pending",
      request_status: "collecting",
      invited_at: "2026-12-24T12:00:00+05:30",
    })
    expect(inboxItem.estimated_fare_paise).toBe(300000)
    // Inbox item must reject private owner address fields
    expect(
      v2IncomingRequestItemSchema.safeParse({
        ...inboxItem,
        pickup_address: "Flat 402, Secret Street, Pune",
      }).success,
    ).toBe(false)

    expect(
      acceptV2RequestSchema.safeParse({
        recipient_id: UUID_1,
        expected_rate_paise_per_km: 1500,
      }).success,
    ).toBe(true)
    expect(
      acceptV2RequestSchema.safeParse({
        recipient_id: UUID_1,
        expected_rate_paise_per_km: 0,
      }).success,
    ).toBe(false)

    expect(
      rejectV2RequestSchema.parse({
        recipient_id: UUID_1,
        reason: "  Busy with maintenance  ",
        idempotency_key: UUID_2,
      }),
    ).toEqual({
      recipient_id: UUID_1,
      reason: "Busy with maintenance",
      idempotency_key: UUID_2,
    })

    expect(
      withdrawV2ResponseSchema.parse({
        response_id: UUID_2,
        reason: "  ",
      }),
    ).toEqual({
      response_id: UUID_2,
      reason: null,
    })

    expect(
      getRequestResponsesQuerySchema.parse({
        request_id: UUID_1,
      }),
    ).toEqual({
      request_id: UUID_1,
      sort: "accepted_at",
    })
    expect(
      getRequestResponsesQuerySchema.safeParse({
        request_id: UUID_1,
        category: "medium",
        sort: "rating_desc",
      }).success,
    ).toBe(true)
    expect(
      getRequestResponsesQuerySchema.safeParse({
        request_id: UUID_1,
        sort: "invalid_sort",
      }).success,
    ).toBe(false)

    expect(
      getAmbulanceProfileQuerySchema.safeParse({
        response_id: UUID_2,
      }).success,
    ).toBe(true)

    const card = v2ComparisonCardSchema.parse({
      response_id: UUID_2,
      driver_name: "Ramesh Patil",
      driver_photo_url: "https://signed.example/driver.jpg",
      ambulance_photo_url: null,
      verified: true,
      category: "advanced",
      facilities: ["Oxygen", "Ventilator"],
      average_rating: 4.8,
      review_count: 14,
      rate_paise_per_km: 1800,
      estimated_fare_paise: 270000,
      expires_at: "2026-12-24T12:15:00+05:30",
    })
    expect(card.category).toBe("advanced")

    expect(
      v2RequestResponsesResultSchema.safeParse({
        request_id: UUID_1,
        request_status: "collecting",
        distance_metres: 150000,
        expires_at: "2026-12-24T12:15:00+05:30",
        items: [{ ...card, accepted_at: "2026-12-24T12:02:00+05:30" }],
      }).success,
    ).toBe(true)

    expect(
      v2AmbulanceProfileSchema.safeParse({
        ...card,
        request_id: UUID_1,
        distance_metres: 150000,
        ambulance_model: "Force Traveller",
        accepted_at: "2026-12-24T12:02:00+05:30",
      }).success,
    ).toBe(true)

    // Comparison card must reject extra private contact fields
    expect(
      v2ComparisonCardSchema.safeParse({
        ...card,
        phone: "+919876543210",
      }).success,
    ).toBe(false)

    expect(
      getAvailableSlotsSchema.safeParse({
        response_id: UUID_2,
        from_date: "2026-12-24",
        to_date: "2026-12-26",
      }).success,
    ).toBe(true)
    expect(
      getAvailableSlotsSchema.safeParse({
        response_id: UUID_2,
      }).success,
    ).toBe(true)
    expect(
      getAvailableSlotsSchema.safeParse({
        response_id: UUID_2,
        from_date: "2026-12-27",
        to_date: "2026-12-26",
      }).success,
    ).toBe(false)

    expect(
      v2AvailableSlotSchema.safeParse({
        start_at: "2026-12-25T09:30:00+05:30",
        expected_end_at: "2026-12-25T13:30:00+05:30",
      }).success,
    ).toBe(true)
    expect(
      v2AvailableSlotsResultSchema.safeParse({
        response_id: UUID_2,
        request_id: UUID_1,
        timezone: "Asia/Kolkata",
        horizon_days: 30,
        distance_metres: 150000,
        slots: [
          {
            start_at: "2026-12-25T09:30:00+05:30",
            expected_end_at: "2026-12-25T13:30:00+05:30",
          },
        ],
      }).success,
    ).toBe(true)

    expect(
      confirmSelectedBookingSchema.safeParse({
        request_id: UUID_1,
        response_id: UUID_2,
        start_at: "2026-12-25T09:30:00+05:30",
        payment_method: "online",
      }).success,
    ).toBe(true)

    expect(
      rescheduleV2BookingSchema.safeParse({
        booking_id: UUID_3,
        start_at: "2026-12-25T11:00:00+05:30",
        revision: 2,
      }).success,
    ).toBe(true)

    expect(
      v2UpdateRideStatusSchema.safeParse({
        booking_id: UUID_3,
        next_status: "driver_en_route",
        rider_reported_fare_paise: 10000,
      }).success,
    ).toBe(false)
    expect(
      v2UpdateRideStatusSchema.safeParse({
        booking_id: UUID_3,
        next_status: "completed",
        rider_reported_fare_paise: 270000,
      }).success,
    ).toBe(true)

    expect(
      startPickupSchema.parse({
        booking_id: UUID_3,
        idempotency_key: UUID_1,
      }),
    ).toEqual({
      booking_id: UUID_3,
      idempotency_key: UUID_1,
    })

    expect(
      getLiveLocationSchema.parse({
        booking_id: UUID_3,
      }),
    ).toEqual({
      booking_id: UUID_3,
    })

    expect(
      v2LiveLocationResultSchema.safeParse({
        booking_id: UUID_3,
        status: "driver_en_route",
        tracking_active: true,
        latitude: 18.5204,
        longitude: 73.8567,
        heading: 90,
        speed_mps: 8.2,
        accuracy_meters: 10,
        updated_at: "2026-12-25T09:15:00.000Z",
        is_stale: false,
        stale_after_seconds: 60,
      }).success,
    ).toBe(true)

    expect(
      v2LiveLocationResultSchema.safeParse({
        booking_id: UUID_3,
        status: "completed",
        tracking_active: false,
        latitude: null,
        longitude: null,
        heading: null,
        speed_mps: null,
        accuracy_meters: null,
        updated_at: null,
        is_stale: null,
        stale_after_seconds: 60,
      }).success,
    ).toBe(true)

    expect(
      myBookingsQuerySchema.parse({
        status: "confirmed",
      }),
    ).toEqual({
      status: "confirmed",
      page: 1,
      page_size: 20,
    })

    expect(
      cancelV2BookingSchema.safeParse({
        booking_id: UUID_3,
        reason: "   ",
      }).success,
    ).toBe(false)

    expect(
      cancelV2BookingSchema.parse({
        booking_id: UUID_3,
        reason: "  Plans changed  ",
        idempotency_key: UUID_1,
      }),
    ).toEqual({
      booking_id: UUID_3,
      reason: "Plans changed",
      idempotency_key: UUID_1,
    })

    const sampleV2Booking = {
      contract_version: "v2" as const,
      id: UUID_3,
      booking_code: "DF-20261224-CONF01",
      user_id: UUID_1,
      assigned_rider_id: UUID_2,
      request_id: UUID_4,
      selected_response_id: UUID_5,
      ambulance_id: "66666666-6666-4666-8666-666666666666",
      city_id: "77777777-7777-4777-8777-777777777777",
      dispatch_mode: "user_selected" as const,
      status: "confirmed" as const,
      payment_method: "cash" as const,
      ride_payment_status: null,
      scheduled_start_at: "2026-12-25T10:00:00+05:30",
      expected_end_at: "2026-12-25T11:30:00+05:30",
      schedule_revision: 1,
      estimated_distance_meters: 150000,
      estimated_fare_paise: 300000,
      agreed_fare_paise: 300000,
      commission_rate_bps_snapshot: 200,
      commission_amount_paise: 6000,
      commission_settled: false,
      created_at: "2026-12-24T08:00:00.000Z",
      updated_at: "2026-12-24T08:00:00.000Z",
    }

    expect(
      v2BookingConfirmationResultSchema.safeParse({
        booking: sampleV2Booking,
        request_status: "confirmed",
        selected_response_id: UUID_5,
        notification_intent_ids: [UUID_1],
      }).success,
    ).toBe(true)

    expect(
      v2RescheduleResultSchema.safeParse({
        booking: { ...sampleV2Booking, schedule_revision: 2 },
        previous_revision: 1,
        schedule_revision: 2,
        notification_intent_ids: [UUID_1, UUID_2],
      }).success,
    ).toBe(true)
  })

  it("keeps @workspace/shared source files free of React, Next.js, Expo, React Native, or Deno runtime imports", () => {
    const currentDir = dirname(fileURLToPath(import.meta.url))
    const sharedSrcDir = resolve(currentDir, "..")

    const collectSourceFiles = (dir: string): string[] => {
      const files: string[] = []
      for (const entry of readdirSync(dir)) {
        if (entry === "__tests__") continue
        const full = join(dir, entry)
        if (statSync(full).isDirectory()) {
          files.push(...collectSourceFiles(full))
        } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
          files.push(full)
        }
      }
      return files
    }

    const forbiddenPatterns = [
      /from\s+["']react(?:\/|["'])/,
      /from\s+["']react-dom(?:\/|["'])/,
      /from\s+["']react-native(?:\/|["'])/,
      /from\s+["']next(?:\/|["'])/,
      /from\s+["']expo(?:-|\/|["'])/,
      /from\s+["']jsr:/,
      /from\s+["']https?:\/\//,
      /\bDeno\./,
    ]

    const sourceFiles = collectSourceFiles(sharedSrcDir)
    expect(sourceFiles.length).toBeGreaterThan(5)

    for (const filePath of sourceFiles) {
      const content = readFileSync(filePath, "utf8")
      for (const pattern of forbiddenPatterns) {
        expect(pattern.test(content)).toBe(false)
      }
    }
  })
})
