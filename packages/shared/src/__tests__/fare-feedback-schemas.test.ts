import { describe, expect, it } from "vitest"
import { COMPLAINT_CATEGORIES } from "../constants/domain"
import {
  ADMIN_COMPLAINT_STATUSES,
  ADMIN_FARE_DISPUTE_STATUSES,
  FARE_CHANGE_DECISIONS,
  adminResolveFareDisputeSchema,
  adminUpdateComplaintSchema,
  requestFareChangeSchema,
  respondFareChangeSchema,
  submitComplaintSchema,
  submitRideFeedbackSchema,
  submitUserFareConfirmationSchema,
} from "../schemas/fare-feedback"

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111"
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222"

describe("requestFareChangeSchema", () => {
  it("accepts valid fare change requests and trims reason", () => {
    expect(
      requestFareChangeSchema.parse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 15000,
        reason: "  Route detour due to waterlogging  ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      proposed_fare_paise: 15000,
      reason: "Route detour due to waterlogging",
    })

    expect(
      requestFareChangeSchema.parse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 0,
        reason: "NGO waived fare",
      }).proposed_fare_paise,
    ).toBe(0)
  })

  it("rejects negative fare, short/long reason, invalid UUID, and extra fields", () => {
    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: -1,
        reason: "Valid reason",
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 12000.5,
        reason: "Valid reason",
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 2_147_483_648,
        reason: "Valid reason",
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 15000,
        reason: "  ab ",
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 15000,
        reason: "x".repeat(501),
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: "not-a-uuid",
        proposed_fare_paise: 15000,
        reason: "Valid reason",
      }).success,
    ).toBe(false)

    expect(
      requestFareChangeSchema.safeParse({
        booking_id: VALID_UUID_1,
        proposed_fare_paise: 15000,
        reason: "Valid reason",
        extra: true,
      }).success,
    ).toBe(false)
  })
})

describe("respondFareChangeSchema", () => {
  it("exports allowed decisions and validates approved/rejected", () => {
    expect(FARE_CHANGE_DECISIONS).toEqual(["approved", "rejected"])

    expect(
      respondFareChangeSchema.parse({
        request_id: VALID_UUID_1,
        decision: "approved",
      }),
    ).toEqual({
      request_id: VALID_UUID_1,
      decision: "approved",
    })

    expect(
      respondFareChangeSchema.parse({
        request_id: VALID_UUID_2,
        decision: "rejected",
      }),
    ).toEqual({
      request_id: VALID_UUID_2,
      decision: "rejected",
    })
  })

  it("rejects non-decision statuses and extra fields", () => {
    expect(
      respondFareChangeSchema.safeParse({
        request_id: VALID_UUID_1,
        decision: "pending",
      }).success,
    ).toBe(false)

    expect(
      respondFareChangeSchema.safeParse({
        request_id: VALID_UUID_1,
        decision: "expired",
      }).success,
    ).toBe(false)

    expect(
      respondFareChangeSchema.safeParse({
        request_id: VALID_UUID_1,
        decision: "approved",
        extra: 1,
      }).success,
    ).toBe(false)
  })
})

describe("submitUserFareConfirmationSchema", () => {
  it("accepts non-negative integer confirmed fares", () => {
    expect(
      submitUserFareConfirmationSchema.parse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: 15000,
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      confirmed_fare_paise: 15000,
    })

    expect(
      submitUserFareConfirmationSchema.parse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: 0,
      }).confirmed_fare_paise,
    ).toBe(0)
  })

  it("rejects negative, float, overflow, and extra fields", () => {
    expect(
      submitUserFareConfirmationSchema.safeParse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: -500,
      }).success,
    ).toBe(false)

    expect(
      submitUserFareConfirmationSchema.safeParse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: 100.25,
      }).success,
    ).toBe(false)

    expect(
      submitUserFareConfirmationSchema.safeParse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: 2_147_483_648,
      }).success,
    ).toBe(false)

    expect(
      submitUserFareConfirmationSchema.safeParse({
        booking_id: VALID_UUID_1,
        confirmed_fare_paise: 15000,
        extra: "nope",
      }).success,
    ).toBe(false)
  })
})

describe("submitRideFeedbackSchema", () => {
  it("accepts ratings 1..5 and normalizes blank optional comments to null", () => {
    expect(
      submitRideFeedbackSchema.parse({
        booking_id: VALID_UUID_1,
        rating: 5,
        comment: "  Very prompt and courteous driver  ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      rating: 5,
      comment: "Very prompt and courteous driver",
    })

    expect(
      submitRideFeedbackSchema.parse({
        booking_id: VALID_UUID_1,
        rating: 1,
        comment: "   ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      rating: 1,
      comment: null,
    })

    expect(
      submitRideFeedbackSchema.parse({
        booking_id: VALID_UUID_1,
        rating: 4,
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      rating: 4,
    })
  })

  it("rejects out-of-range ratings, non-integer ratings, and long comments", () => {
    expect(
      submitRideFeedbackSchema.safeParse({
        booking_id: VALID_UUID_1,
        rating: 0,
      }).success,
    ).toBe(false)

    expect(
      submitRideFeedbackSchema.safeParse({
        booking_id: VALID_UUID_1,
        rating: 6,
      }).success,
    ).toBe(false)

    expect(
      submitRideFeedbackSchema.safeParse({
        booking_id: VALID_UUID_1,
        rating: 4.5,
      }).success,
    ).toBe(false)

    expect(
      submitRideFeedbackSchema.safeParse({
        booking_id: VALID_UUID_1,
        rating: 5,
        comment: "a".repeat(1001),
      }).success,
    ).toBe(false)
  })
})

describe("submitComplaintSchema", () => {
  it("accepts general and booking-linked complaints across all categories", () => {
    for (const category of COMPLAINT_CATEGORIES) {
      expect(
        submitComplaintSchema.parse({
          category,
          description: "Detailed complaint description exceeding ten chars.",
        }),
      ).toEqual({
        category,
        description: "Detailed complaint description exceeding ten chars.",
      })
    }

    expect(
      submitComplaintSchema.parse({
        booking_id: VALID_UUID_1,
        category: "overcharging",
        description: "Driver demanded extra fare after drop-off.",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      category: "overcharging",
      description: "Driver demanded extra fare after drop-off.",
    })
  })

  it("rejects invalid category, short/long description, and invalid booking_id", () => {
    expect(
      submitComplaintSchema.safeParse({
        category: "unknown_category",
        description: "Valid long complaint description",
      }).success,
    ).toBe(false)

    expect(
      submitComplaintSchema.safeParse({
        category: "delay",
        description: "Too short",
      }).success,
    ).toBe(false)

    expect(
      submitComplaintSchema.safeParse({
        category: "delay",
        description: "d".repeat(2001),
      }).success,
    ).toBe(false)

    expect(
      submitComplaintSchema.safeParse({
        booking_id: "bad-uuid",
        category: "safety",
        description: "Driver sped dangerously through traffic.",
      }).success,
    ).toBe(false)
  })
})

describe("adminResolveFareDisputeSchema", () => {
  it("validates under_review and resolved transitions with notes", () => {
    expect(ADMIN_FARE_DISPUTE_STATUSES).toEqual(["under_review", "resolved"])

    expect(
      adminResolveFareDisputeSchema.parse({
        booking_id: VALID_UUID_1,
        status: "under_review",
        notes: "  Contacted rider and passenger  ",
      }),
    ).toEqual({
      booking_id: VALID_UUID_1,
      status: "under_review",
      notes: "Contacted rider and passenger",
    })
  })

  it("rejects non-admin dispute statuses and invalid notes", () => {
    expect(
      adminResolveFareDisputeSchema.safeParse({
        booking_id: VALID_UUID_1,
        status: "flagged",
        notes: "Valid notes",
      }).success,
    ).toBe(false)

    expect(
      adminResolveFareDisputeSchema.safeParse({
        booking_id: VALID_UUID_1,
        status: "resolved",
        notes: "ab",
      }).success,
    ).toBe(false)

    expect(
      adminResolveFareDisputeSchema.safeParse({
        booking_id: VALID_UUID_1,
        status: "resolved",
        notes: "n".repeat(1001),
      }).success,
    ).toBe(false)
  })
})

describe("adminUpdateComplaintSchema", () => {
  it("allows in_review without notes and requires notes on resolved/dismissed", () => {
    expect(ADMIN_COMPLAINT_STATUSES).toEqual([
      "in_review",
      "resolved",
      "dismissed",
    ])

    expect(
      adminUpdateComplaintSchema.parse({
        complaint_id: VALID_UUID_1,
        status: "in_review",
      }),
    ).toEqual({
      complaint_id: VALID_UUID_1,
      status: "in_review",
    })

    expect(
      adminUpdateComplaintSchema.parse({
        complaint_id: VALID_UUID_1,
        status: "resolved",
        resolution_notes: "  Refunded difference and warned rider  ",
      }),
    ).toEqual({
      complaint_id: VALID_UUID_1,
      status: "resolved",
      resolution_notes: "Refunded difference and warned rider",
    })

    expect(
      adminUpdateComplaintSchema.parse({
        complaint_id: VALID_UUID_1,
        status: "dismissed",
        resolution_notes: "No policy violation found",
      }),
    ).toEqual({
      complaint_id: VALID_UUID_1,
      status: "dismissed",
      resolution_notes: "No policy violation found",
    })
  })

  it("rejects open status and missing/short resolution notes on close", () => {
    expect(
      adminUpdateComplaintSchema.safeParse({
        complaint_id: VALID_UUID_1,
        status: "open",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateComplaintSchema.safeParse({
        complaint_id: VALID_UUID_1,
        status: "resolved",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateComplaintSchema.safeParse({
        complaint_id: VALID_UUID_1,
        status: "dismissed",
        resolution_notes: "  ok ",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateComplaintSchema.safeParse({
        complaint_id: VALID_UUID_1,
        status: "resolved",
        resolution_notes: "x".repeat(1001),
      }).success,
    ).toBe(false)
  })
})
