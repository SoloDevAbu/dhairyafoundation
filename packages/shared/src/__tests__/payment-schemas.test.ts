import { describe, expect, it } from "vitest"
import {
  adminRecordCommissionSettlementSchema,
  createCommissionSettlementOrderSchema,
  createDonationOrderSchema,
  createRidePaymentOrderSchema,
  donationReceiptSchema,
  getDonationReceiptSchema,
  reconcileRazorpayOrderSchema,
} from "../schemas/payment"

const VALID_UUID = "11111111-1111-4111-8111-111111111111"

describe("createRidePaymentOrderSchema and createCommissionSettlementOrderSchema", () => {
  it("validates booking_id UUID and rejects extra fields", () => {
    expect(
      createRidePaymentOrderSchema.parse({ booking_id: VALID_UUID }),
    ).toEqual({ booking_id: VALID_UUID })

    expect(
      createRidePaymentOrderSchema.safeParse({ booking_id: "not-a-uuid" }).success,
    ).toBe(false)

    expect(
      createRidePaymentOrderSchema.safeParse({
        booking_id: VALID_UUID,
        amount_paise: 100,
      }).success,
    ).toBe(false)

    expect(createCommissionSettlementOrderSchema.safeParse({}).success).toBe(true)
    expect(
      createCommissionSettlementOrderSchema.safeParse({ rider_id: VALID_UUID })
        .success,
    ).toBe(false)
  })
})

describe("createDonationOrderSchema (Section 80G & non-80G)", () => {
  it("enforces amount bounds (100..100000000 paise)", () => {
    expect(
      createDonationOrderSchema.safeParse({ amount_paise: 99 }).success,
    ).toBe(false)
    expect(
      createDonationOrderSchema.safeParse({ amount_paise: 100_000_001 }).success,
    ).toBe(false)

    const minValid = createDonationOrderSchema.parse({ amount_paise: 100 })
    expect(minValid.donor_name).toBe("Anonymous Well-Wisher")
    expect(minValid.requires_80g).toBe(false)
    expect(minValid.donor_pan).toBeNull()
  })

  it("validates strict Section 80G fields and normalizes PAN/phone/email", () => {
    const valid80g = createDonationOrderSchema.parse({
      amount_paise: 100_000,
      requires_80g: true,
      donor_name: "  Ramesh Sharma  ",
      donor_email: "  RAMESH@EXAMPLE.COM ",
      donor_phone: "98765 43210",
      donor_pan: " abcde1234f ",
      donor_address: "12 MG Road, Silchar, Assam 788001",
      notes: "For ambulance fuel",
    })

    expect(valid80g).toEqual({
      amount_paise: 100_000,
      requires_80g: true,
      donor_name: "Ramesh Sharma",
      donor_email: "ramesh@example.com",
      donor_phone: "+919876543210",
      donor_pan: "ABCDE1234F",
      donor_address: "12 MG Road, Silchar, Assam 788001",
      notes: "For ambulance fuel",
    })
  })

  it("rejects requires_80g = true when PAN, address, name, or contact is missing/invalid", () => {
    // Missing PAN & address
    expect(
      createDonationOrderSchema.safeParse({
        amount_paise: 50_000,
        requires_80g: true,
        donor_name: "Priya Das",
        donor_email: "priya@example.com",
      }).success,
    ).toBe(false)

    // Invalid PAN format
    expect(
      createDonationOrderSchema.safeParse({
        amount_paise: 50_000,
        requires_80g: true,
        donor_name: "Priya Das",
        donor_email: "priya@example.com",
        donor_pan: "INVALID123",
        donor_address: "Silchar, Assam",
      }).success,
    ).toBe(false)

    // Missing both email and phone
    expect(
      createDonationOrderSchema.safeParse({
        amount_paise: 50_000,
        requires_80g: true,
        donor_name: "Priya Das",
        donor_pan: "ABCDE1234F",
        donor_address: "Silchar, Assam",
      }).success,
    ).toBe(false)

    // Short address
    expect(
      createDonationOrderSchema.safeParse({
        amount_paise: 50_000,
        requires_80g: true,
        donor_name: "Priya Das",
        donor_phone: "9876543210",
        donor_pan: "ABCDE1234F",
        donor_address: "ABC",
      }).success,
    ).toBe(false)
  })
})

describe("reconcile, admin settlement, and donation receipt schemas", () => {
  it("validates reconcileRazorpayOrderSchema and adminRecordCommissionSettlementSchema", () => {
    expect(
      reconcileRazorpayOrderSchema.parse({
        entity_type: "donation",
        razorpay_order_id: "order_12345678",
      }),
    ).toEqual({
      entity_type: "donation",
      razorpay_order_id: "order_12345678",
    })

    expect(
      adminRecordCommissionSettlementSchema.safeParse({
        rider_id: VALID_UUID,
        amount_paise: 0,
        notes: "Cash handed over at NGO office",
      }).success,
    ).toBe(false)

    expect(
      adminRecordCommissionSettlementSchema.parse({
        rider_id: VALID_UUID,
        amount_paise: 2500,
        notes: "  Cash receipt #42 at Silchar office  ",
      }),
    ).toEqual({
      rider_id: VALID_UUID,
      amount_paise: 2500,
      notes: "Cash receipt #42 at Silchar office",
    })
  })

  it("validates getDonationReceiptSchema and donationReceiptSchema", () => {
    expect(
      getDonationReceiptSchema.parse({
        donation_id: VALID_UUID,
        razorpay_order_id: "order_abcdef12",
      }),
    ).toEqual({
      donation_id: VALID_UUID,
      razorpay_order_id: "order_abcdef12",
    })

    expect(
      donationReceiptSchema.safeParse({
        donation_id: VALID_UUID,
        receipt_number: "DF-80G-2026-000001",
        receipt_issued_at: "2026-12-12T10:00:00.000Z",
        captured_at: "2026-12-12T10:00:00.000Z",
        amount_paise: 100_000,
        currency: "INR",
        requires_80g: true,
        donor_name: "Ramesh Sharma",
        donor_pan_masked: "XXXXX1234X",
        donor_address: "12 MG Road, Silchar",
        ngo_80g_registration_number: "80G-REG-123",
        ngo_pan: "AAACT1234A",
        razorpay_order_id: "order_abcdef12",
        razorpay_payment_id: "pay_abcdef12",
      }).success,
    ).toBe(true)

    expect(
      donationReceiptSchema.safeParse({
        donation_id: VALID_UUID,
        receipt_number: "DF-80G-2026-000001",
        receipt_issued_at: "2026-12-12T10:00:00.000Z",
        captured_at: "2026-12-12T10:00:00.000Z",
        amount_paise: 100_000,
        currency: "INR",
        requires_80g: true,
        donor_name: "Ramesh Sharma",
        donor_pan_masked: "ABCDE1234F",
        donor_address: "12 MG Road, Silchar",
        ngo_80g_registration_number: null,
        ngo_pan: null,
        razorpay_order_id: "order_abcdef12",
        razorpay_payment_id: "pay_abcdef12",
      }).success,
    ).toBe(false)
  })
})
