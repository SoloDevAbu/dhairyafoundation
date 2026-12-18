import { describe, expect, it } from "vitest"

import { parseRpcError } from "../rpc-error"

describe("parseRpcError", () => {
  it("returns null when there is no error", () => {
    expect(parseRpcError(null)).toBeNull()
    expect(parseRpcError(undefined)).toBeNull()
  })

  it("parses a known [CODE] message", () => {
    expect(
      parseRpcError({
        message:
          "[COMMISSION_DUES_LIMIT_REACHED] Settle pending commission dues before going online.",
        code: "P0001",
      })
    ).toEqual({
      code: "COMMISSION_DUES_LIMIT_REACHED",
      message: "Settle pending commission dues before going online.",
    })
  })

  it("maps an unknown code to INTERNAL_ERROR", () => {
    expect(parseRpcError({ message: "[MADE_UP_CODE] nope" })?.code).toBe(
      "INTERNAL_ERROR"
    )
  })

  it("never passes raw Postgres text through", () => {
    const parsed = parseRpcError({
      message: 'duplicate key value violates unique constraint "profiles_pkey"',
      code: "23505",
    })

    expect(parsed?.code).toBe("INTERNAL_ERROR")
    expect(parsed?.message).not.toContain("profiles_pkey")
  })
})
