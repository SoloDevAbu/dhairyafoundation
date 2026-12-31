import { describe, expect, it } from "vitest"

import {
  CSR_MESSAGE_MAX,
  isUtr,
  parseCsrForm,
  parseRupees,
  toCsrRequest,
} from "@/lib/csr-requests"

const VALID = {
  company_name: "Example Ltd",
  contact_person: "Asha Rao",
  email: "csr@example.com",
  phone: "98220 11223",
  amount: "5,00,000",
  message: "",
}

const errorsOf = (data: Parameters<typeof parseCsrForm>[0]) => {
  const result = parseCsrForm(data)
  return result.ok ? [] : Object.keys(result.errors).sort()
}

describe("parseCsrForm", () => {
  it("returns the shape the backend stores", () => {
    expect(parseCsrForm({ ...VALID, email: "CSR@Example.com" })).toEqual({
      ok: true,
      data: {
        ...VALID,
        phone: "+919822011223",
        amount: 500_000,
        message: null,
      },
    })
    expect(errorsOf({ ...VALID, phone: "+91 98220-11223" })).toEqual([])
  })

  it("reports every missing required field", () => {
    expect(errorsOf({})).toEqual([
      "amount",
      "company_name",
      "contact_person",
      "email",
      "phone",
    ])
  })

  it("rejects a bad phone, amount and long message", () => {
    expect(
      errorsOf({
        ...VALID,
        phone: "12345",
        amount: "0",
        message: "a".repeat(CSR_MESSAGE_MAX + 1),
      })
    ).toEqual(["amount", "message", "phone"])
  })
})

describe("toCsrRequest", () => {
  const row = {
    id: "1",
    reference: "CSR-1001",
    created_at: "2026-12-31T10:00:00Z",
    company_name: "Example Ltd",
    contact_person: "Asha Rao",
    email: "csr@example.com",
    phone: "+919822011223",
    amount_paise: 50_000_000,
    message: null,
    status: "in_discussion",
    admin_notes: null,
    received_amount_paise: null,
    received_on: null,
    bank_reference: null,
  }

  it("has a payment only once the transfer is recorded", () => {
    expect(toCsrRequest(row)).toMatchObject({ adminNotes: "", payment: null })
    expect(
      toCsrRequest({
        ...row,
        status: "received",
        received_amount_paise: 49_999_950,
        received_on: "2026-12-31",
        bank_reference: "SBINR52026091800412",
      }).payment
    ).toEqual({
      amountPaise: 49_999_950,
      receivedOn: "2026-12-31",
      bankReference: "SBINR52026091800412",
    })
  })
})

describe("parseRupees", () => {
  it("reads whole rupees only", () => {
    expect(parseRupees("₹12,50,000")).toBe(1_250_000)
    expect(parseRupees("1000.50")).toBeNull()
    expect(parseRupees("-500")).toBeNull()
    expect(parseRupees("")).toBeNull()
  })
})

describe("isUtr", () => {
  it("accepts bank references and rejects short or odd ones", () => {
    expect(isUtr("SBINR52026091800412")).toBe(true)
    expect(isUtr("SBIN123")).toBe(false)
    expect(isUtr("SBINR520260918-0412")).toBe(false)
  })
})
