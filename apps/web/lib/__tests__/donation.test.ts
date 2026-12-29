import { describe, expect, it } from "vitest"

import { buildDonationOrder, type DonationFormValues } from "../donation-form"
import { RECEIPT_WAIT_MS, receiptState } from "../donation-receipt"
import { rupeesToPaise } from "../money"

const values: DonationFormValues = {
  amount: "1000",
  cause: "medical_aid",
  wants80g: false,
  citizen: true,
  donor_name: "",
  donor_email: "",
  donor_phone: "",
  donor_pan: "",
  donor_address: "",
}
const with80g = {
  ...values,
  wants80g: true,
  donor_name: "Asha Patil",
  donor_email: "asha@example.com",
  donor_pan: "abcde1234f",
  donor_address: "12 MG Road, Pune",
}
const errorsOf = (v: DonationFormValues) => {
  const result = buildDonationOrder(v)
  return result.ok ? {} : result.errors
}

describe("rupeesToPaise", () => {
  it("converts typed rupees without rounding errors", () => {
    expect(rupeesToPaise("500")).toBe(50_000)
    expect(rupeesToPaise("1,250.5")).toBe(125_050)
    expect(rupeesToPaise("19.99")).toBe(1_999)
  })
  it("rejects everything else", () => {
    for (const bad of ["", "0", "-5", "abc", "1.234", "1e3"])
      expect(rupeesToPaise(bad)).toBeNull()
  })
})

describe("buildDonationOrder", () => {
  it("allows an anonymous gift and keeps the cause in notes", () => {
    const result = buildDonationOrder(values)
    expect(result).toMatchObject({
      ok: true,
      data: {
        amount_paise: 100_000,
        requires_80g: false,
        donor_name: "Anonymous Well-Wisher",
        donor_pan: null,
        notes: "Cause: Medical Emergency Aid",
      },
    })
  })

  it("needs name, PAN, address and a contact for 80G", () => {
    expect(Object.keys(errorsOf({ ...values, wants80g: true })).sort()).toEqual(
      ["donor_address", "donor_email", "donor_name", "donor_pan"]
    )
    expect(buildDonationOrder(with80g)).toMatchObject({
      ok: true,
      data: { donor_pan: "ABCDE1234F" },
    })
    expect(errorsOf({ ...with80g, donor_pan: "12345" }).donor_pan).toBeTruthy()
  })

  it("does not send a PAN typed before 80G was switched off", () => {
    const result = buildDonationOrder({ ...with80g, wants80g: false })
    expect(result).toMatchObject({
      ok: true,
      data: { donor_pan: null, donor_address: null },
    })
  })

  it("checks amount, citizenship and phone together", () => {
    const errors = errorsOf({
      ...values,
      amount: "50",
      citizen: false,
      donor_phone: "123",
    })
    expect(errors.amount).toContain("₹100")
    expect(errors.citizen).toBeTruthy()
    expect(errors.donor_phone).toContain("10-digit")
    expect(errorsOf({ ...values, amount: "600000" }).amount).toContain(
      "contact us"
    )
  })
})

describe("receiptState", () => {
  const notYet = {
    data: null,
    error: { message: "[NOT_FOUND] Donation receipt not found." },
  }
  it("waits, then says it is slow", () => {
    expect(receiptState(notYet, 0).status).toBe("waiting")
    expect(receiptState(notYet, RECEIPT_WAIT_MS).status).toBe("slow")
  })
  it("stops on a broken link or an unreadable receipt", () => {
    const invalid = { data: null, error: { message: "[VALIDATION_ERROR] x" } }
    expect(receiptState(invalid, 0).status).toBe("error")
    expect(receiptState({ data: {}, error: null }, 0).status).toBe("error")
  })
  it("shows a captured donation", () => {
    const receipt = {
      donation_id: "3f0f8a52-6a50-4c2e-9d0e-0d3c1a4a7b11",
      receipt_number: "DF-DON-2026-000001",
      receipt_issued_at: "2026-12-27T10:00:00Z",
      captured_at: "2026-12-27T10:00:00Z",
      amount_paise: 100_000,
      currency: "INR",
      requires_80g: false,
      donor_name: "Anonymous Well-Wisher",
      donor_pan_masked: null,
      donor_address: null,
      ngo_80g_registration_number: null,
      ngo_pan: null,
      razorpay_order_id: "order_123456",
      razorpay_payment_id: "pay_123456",
    }
    expect(receiptState({ data: receipt, error: null }, 0)).toEqual({
      status: "ready",
      receipt,
    })
  })
})
