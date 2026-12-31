import { describe, expect, it } from "vitest"

import {
  passwordResetRequestSchema,
  passwordResetSchema,
} from "../schemas/auth"

const valid = {
  otp: "123456",
  password: "new-pass-1",
  confirmPassword: "new-pass-1",
}

const errorPaths = (input: unknown) =>
  passwordResetSchema
    .safeParse(input)
    .error?.issues.map((issue) => issue.path[0])

describe("password reset schemas", () => {
  it("trims the email and rejects an invalid one", () => {
    expect(passwordResetRequestSchema.parse({ email: " a@b.in " }).email).toBe(
      "a@b.in"
    )
    expect(passwordResetRequestSchema.safeParse({ email: "a@" }).success).toBe(
      false
    )
  })

  it("accepts a 6-digit code with matching passwords", () => {
    expect(passwordResetSchema.safeParse(valid).success).toBe(true)
  })

  it("rejects a bad code, bad length and mismatched passwords", () => {
    expect(errorPaths({ ...valid, otp: "12a456" })).toEqual(["otp"])
    expect(
      errorPaths({ ...valid, password: "short", confirmPassword: "short" })
    ).toEqual(["password"])
    const long = "x".repeat(73)
    expect(
      errorPaths({ ...valid, password: long, confirmPassword: long })
    ).toEqual(["password"])
    expect(errorPaths({ ...valid, confirmPassword: "other-pass" })).toEqual([
      "confirmPassword",
    ])
  })
})
