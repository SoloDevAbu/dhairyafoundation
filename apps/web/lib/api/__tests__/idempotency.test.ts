import { describe, expect, it } from "vitest"

import { createIdempotencyKey } from "../idempotency"

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

describe("createIdempotencyKey", () => {
  it("returns a UUID v4", () => {
    expect(createIdempotencyKey()).toMatch(UUID_V4)
  })

  it("returns a new key each time", () => {
    expect(createIdempotencyKey()).not.toBe(createIdempotencyKey())
  })
})
