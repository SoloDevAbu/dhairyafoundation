import { describe, expect, it } from "vitest"
import {
  bloodGroupSchema,
  commissionRateBpsSchema,
  coordinateSchema,
  donationAmountPaiseSchema,
  e164PhoneSchema,
  healthResponseDataSchema,
  normalizeIndianPhone,
  paginationQuerySchema,
  paiseSchema,
  panSchema,
  uuidSchema,
} from "../schemas/primitives"

describe("normalizeIndianPhone and e164PhoneSchema", () => {
  it("normalizes 10-digit Indian mobile numbers", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210")
    expect(normalizeIndianPhone("6000000001")).toBe("+916000000001")
    expect(normalizeIndianPhone("98765-43210")).toBe("+919876543210")
    expect(normalizeIndianPhone(" (987) 654 3210 ")).toBe("+919876543210")
  })

  it("normalizes 0-prefixed and 91-prefixed Indian mobile numbers", () => {
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210")
    expect(normalizeIndianPhone("919876543210")).toBe("+919876543210")
  })

  it("preserves already valid E.164 numbers", () => {
    expect(normalizeIndianPhone("+919876543210")).toBe("+919876543210")
    expect(normalizeIndianPhone("+14155552671")).toBe("+14155552671")
  })

  it("fails e164PhoneSchema for invalid normalized inputs", () => {
    for (const bad of ["12345", "5123456789", "01234567890", "abc", "+01234567"]) {
      const normalized = normalizeIndianPhone(bad)
      expect(e164PhoneSchema.safeParse(normalized).success).toBe(false)
    }
  })

  it("accepts valid E.164 numbers in e164PhoneSchema", () => {
    expect(e164PhoneSchema.safeParse("+919876543210").success).toBe(true)
    expect(e164PhoneSchema.safeParse("+14155552671").success).toBe(true)
  })
})

describe("coordinateSchema", () => {
  it("accepts valid WGS84 coordinates including bounds", () => {
    expect(coordinateSchema.parse({ lat: 28.6139, lng: 77.209 })).toEqual({
      lat: 28.6139,
      lng: 77.209,
    })
    expect(coordinateSchema.safeParse({ lat: -90, lng: -180 }).success).toBe(true)
    expect(coordinateSchema.safeParse({ lat: 90, lng: 180 }).success).toBe(true)
  })

  it("rejects out-of-range or non-finite coordinates", () => {
    expect(coordinateSchema.safeParse({ lat: 90.0001, lng: 0 }).success).toBe(false)
    expect(coordinateSchema.safeParse({ lat: -90.0001, lng: 0 }).success).toBe(false)
    expect(coordinateSchema.safeParse({ lat: 0, lng: 180.0001 }).success).toBe(false)
    expect(coordinateSchema.safeParse({ lat: 0, lng: -180.0001 }).success).toBe(false)
    expect(coordinateSchema.safeParse({ lat: Number.NaN, lng: 0 }).success).toBe(false)
  })
})

describe("paiseSchema", () => {
  it("accepts non-negative integers", () => {
    expect(paiseSchema.parse(0)).toBe(0)
    expect(paiseSchema.parse(50000)).toBe(50000)
  })

  it("rejects negative values and decimals", () => {
    expect(paiseSchema.safeParse(-1).success).toBe(false)
    expect(paiseSchema.safeParse(99.5).success).toBe(false)
  })
})

describe("commissionRateBpsSchema", () => {
  it("accepts integer basis points from 0 to 5000", () => {
    expect(commissionRateBpsSchema.parse(0)).toBe(0)
    expect(commissionRateBpsSchema.parse(200)).toBe(200)
    expect(commissionRateBpsSchema.parse(5000)).toBe(5000)
  })

  it("rejects out-of-range or decimal basis points", () => {
    expect(commissionRateBpsSchema.safeParse(-1).success).toBe(false)
    expect(commissionRateBpsSchema.safeParse(5001).success).toBe(false)
    expect(commissionRateBpsSchema.safeParse(250.5).success).toBe(false)
  })
})

describe("paginationQuerySchema", () => {
  it("applies defaults and coerces numeric query strings", () => {
    expect(paginationQuerySchema.parse({})).toEqual({
      page: 1,
      page_size: 20,
      sort_dir: "desc",
    })

    expect(
      paginationQuerySchema.parse({ page: "3", page_size: "50", sort_dir: "asc" }),
    ).toEqual({
      page: 3,
      page_size: 50,
      sort_dir: "asc",
    })
  })

  it("enforces page and page_size bounds", () => {
    expect(paginationQuerySchema.safeParse({ page: 0 }).success).toBe(false)
    expect(paginationQuerySchema.safeParse({ page_size: 0 }).success).toBe(false)
    expect(paginationQuerySchema.safeParse({ page_size: 101 }).success).toBe(false)
  })
})

describe("uuidSchema, bloodGroupSchema, and healthResponseDataSchema", () => {
  it("validates UUIDs and blood groups", () => {
    expect(
      uuidSchema.safeParse("7f3c9b2e-1a4d-4c88-9b3e-55c92b0c8e11").success,
    ).toBe(true)
    expect(uuidSchema.safeParse("not-a-uuid").success).toBe(false)
    expect(bloodGroupSchema.safeParse("O+").success).toBe(true)
    expect(bloodGroupSchema.safeParse("X+").success).toBe(false)
  })

  it("validates the canonical health endpoint payload", () => {
    expect(
      healthResponseDataSchema.safeParse({
        status: "healthy",
        service: "dhairyafoundation-backend",
        environment: "local",
        database: {
          connected: true,
          postgis_version: "3.4.2",
          server_time_utc: "2026-12-03T15:00:00.000Z",
        },
      }).success,
    ).toBe(true)

    expect(
      healthResponseDataSchema.safeParse({
        status: "healthy",
        service: "dhairyafoundation-backend",
        environment: "local",
        database: {
          connected: false,
          postgis_version: "3.4.2",
          server_time_utc: "2026-12-03T15:00:00.000Z",
        },
      }).success,
    ).toBe(false)
  })
})

describe("panSchema and donationAmountPaiseSchema", () => {
  it("normalizes and validates Indian PAN strings", () => {
    expect(panSchema.parse(" abcde1234f ")).toBe("ABCDE1234F")
    expect(panSchema.parse("ABCDE1234F")).toBe("ABCDE1234F")
    expect(panSchema.safeParse("ABCD1234F").success).toBe(false)
    expect(panSchema.safeParse("12345ABCDE").success).toBe(false)
    expect(panSchema.safeParse("ABCDE12345").success).toBe(false)
    expect(panSchema.safeParse("ABCDE1234F1").success).toBe(false)
  })

  it("enforces donation amount bounds in paise (100 to 100000000)", () => {
    expect(donationAmountPaiseSchema.parse(100)).toBe(100)
    expect(donationAmountPaiseSchema.parse(50_000)).toBe(50_000)
    expect(donationAmountPaiseSchema.parse(100_000_000)).toBe(100_000_000)

    expect(donationAmountPaiseSchema.safeParse(99).success).toBe(false)
    expect(donationAmountPaiseSchema.safeParse(0).success).toBe(false)
    expect(donationAmountPaiseSchema.safeParse(-100).success).toBe(false)
    expect(donationAmountPaiseSchema.safeParse(100_000_001).success).toBe(false)
    expect(donationAmountPaiseSchema.safeParse(500.5).success).toBe(false)
  })
})
