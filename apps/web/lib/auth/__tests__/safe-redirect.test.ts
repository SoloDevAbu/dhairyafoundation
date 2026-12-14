import { describe, expect, it } from "vitest"

import { safeNextPath } from "../safe-redirect"

describe("safeNextPath", () => {
  it.each(["/profile", "/admin/users?page=2", "/donate#form"])(
    "keeps the relative path %s",
    (path) => {
      expect(safeNextPath(path)).toBe(path)
    }
  )

  it.each([
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/\tevil",
    "javascript:alert(1)",
    "profile",
    "",
  ])("falls back for %j", (value) => {
    expect(safeNextPath(value)).toBe("/")
  })

  it("falls back for non-strings and uses the given fallback", () => {
    expect(safeNextPath(undefined)).toBe("/")
    expect(safeNextPath(["/x"], "/admin")).toBe("/admin")
  })
})
