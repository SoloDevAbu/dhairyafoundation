import { ERROR_CODES } from "@workspace/shared"
import { describe, expect, it } from "vitest"

import { ERROR_MESSAGES, getErrorMessage } from "../error-messages"

describe("error messages", () => {
  it("has a non-empty message for every backend error code", () => {
    for (const code of Object.values(ERROR_CODES)) {
      expect(ERROR_MESSAGES[code]?.trim().length, code).toBeGreaterThan(0)
    }
  })

  it("has no messages for codes the backend does not define", () => {
    expect(Object.keys(ERROR_MESSAGES).sort()).toEqual(
      Object.values(ERROR_CODES).sort()
    )
  })

  it("falls back to the generic message for unknown codes", () => {
    expect(getErrorMessage("SOMETHING_NEW")).toBe(ERROR_MESSAGES.INTERNAL_ERROR)
  })
})
