import { describe, expect, it } from "vitest"

import {
  CSR_MESSAGE_MAX,
  isUtr,
  parseRupees,
  validateCsrForm,
} from "@/lib/csr-requests"

const VALID = {
  company_name: "Example Ltd",
  contact_person: "Asha Rao",
  email: "csr@example.com",
  phone: "98220 11223",
  amount: "5,00,000",
  message: "",
}

describe("validateCsrForm", () => {
  it("accepts a complete form without a message", () => {
    expect(validateCsrForm(VALID)).toEqual({})
    expect(validateCsrForm({ ...VALID, phone: "+91 98220-11223" })).toEqual({})
  })

  it("reports every missing required field", () => {
    expect(Object.keys(validateCsrForm({}))).toEqual([
      "company_name",
      "contact_person",
      "email",
      "phone",
      "amount",
    ])
  })

  it("rejects a bad phone, amount and long message", () => {
    const errors = validateCsrForm({
      ...VALID,
      phone: "12345",
      amount: "0",
      message: "a".repeat(CSR_MESSAGE_MAX + 1),
    })
    expect(Object.keys(errors)).toEqual(["phone", "amount", "message"])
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
