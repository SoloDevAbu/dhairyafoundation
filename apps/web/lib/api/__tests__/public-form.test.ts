import { describe, expect, it } from "vitest"

import type { ApiErrorResponse } from "@workspace/shared"
import { publicBloodRequestSchema } from "@workspace/shared"

import { issuesToFieldErrors, serverFieldErrors } from "../public-form"

describe("issuesToFieldErrors", () => {
  it("keeps the first message per top-level field", () => {
    const result = publicBloodRequestSchema.safeParse({
      requester_name: "A",
      requester_phone: "123",
      patient_name: "Suresh Verma",
      blood_group: "B+",
      units_required: 2,
      urgency: "urgent",
      hospital_name: "Visit www.example.com",
      hospital_address: "Ward 4, Civil Lines",
    })
    expect(result.success).toBe(false)
    if (result.success) return
    const errors = issuesToFieldErrors<string>(result.error.issues)
    expect(Object.keys(errors).sort()).toEqual([
      "hospital_name",
      "requester_name",
      "requester_phone",
    ])
    expect(errors.hospital_name).toMatch(/URLs/)
    expect(errors.requester_phone).toBe("Enter a valid 10-digit mobile number.")
  })

  it("accepts a valid request and normalises the phone", () => {
    const result = publicBloodRequestSchema.safeParse({
      requester_name: "Ananya Verma",
      requester_phone: "99001 44556",
      patient_name: "Suresh Verma",
      blood_group: "O-",
      units_required: 1,
      urgency: "critical",
      hospital_name: "Government Medical College",
      hospital_address: "Ward 4, Civil Lines, Yavatmal",
      needed_by: null,
    })
    expect(result.success).toBe(true)
    if (result.success)
      expect(result.data.requester_phone).toBe("+919900144556")
  })
})

describe("serverFieldErrors", () => {
  const envelope = (details?: Record<string, unknown>): ApiErrorResponse => ({
    ok: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Request validation failed.",
      details,
      request_id: "r1",
    },
  })

  it("maps backend field_errors to the first message per field", () => {
    expect(
      serverFieldErrors(
        envelope({
          field_errors: {
            requester_phone: ["Bad phone", "Second"],
            "hospital_name.0": ["Too short"],
          },
        })
      )
    ).toEqual({ requester_phone: "Bad phone", hospital_name: "Too short" })
  })

  it("returns nothing when there are no field errors", () => {
    expect(serverFieldErrors(envelope())).toEqual({})
    expect(serverFieldErrors(envelope({ field_errors: "oops" }))).toEqual({})
  })
})

describe("issuesToFieldErrors keeps plain messages", () => {
  it("does not replace the contact 'phone or email' rule", () => {
    const errors = issuesToFieldErrors<string>([
      {
        path: ["phone"],
        message: "At least one contact method (phone or email) is required",
      },
    ])
    expect(errors.phone).toMatch(/phone or email/)
  })
})
