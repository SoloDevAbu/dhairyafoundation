import { describe, expect, it } from "vitest"

import {
  ADMIN_IDLE_MS,
  ADMIN_MAX_MS,
  isAdminSessionExpired,
  signedInAt,
} from "../admin-session"

const NOW = 1_800_000_000_000
const MINUTE = 60_000
/** Claims for a sign-in `ago` ms before NOW, with a freshly refreshed token. */
const claims = (ago: number) => ({
  amr: [{ method: "password", timestamp: (NOW - ago) / 1000 }],
  iat: NOW / 1000,
})

describe("signedInAt", () => {
  it("uses the sign-in time, not the token refresh time", () => {
    expect(signedInAt(claims(60 * MINUTE))).toBe(NOW - 60 * MINUTE)
  })

  it("falls back to iat, then to 0", () => {
    expect(signedInAt({ amr: ["pwd"], iat: 5 })).toBe(5000)
    expect(signedInAt({})).toBe(0)
  })
})

describe("isAdminSessionExpired", () => {
  it("accepts a new sign-in with no cookie or an old one", () => {
    expect(isAdminSessionExpired(claims(MINUTE), undefined, NOW)).toBe(false)
    const old = String(NOW - 100 * MINUTE)
    expect(isAdminSessionExpired(claims(MINUTE), old, NOW)).toBe(false)
  })

  it("accepts a session in use and rejects an idle one", () => {
    const signedIn = claims(3 * 60 * MINUTE)
    const recent = String(NOW - 5 * MINUTE)
    const idle = String(NOW - ADMIN_IDLE_MS - 1)
    expect(isAdminSessionExpired(signedIn, recent, NOW)).toBe(false)
    expect(isAdminSessionExpired(signedIn, idle, NOW)).toBe(true)
  })

  it("rejects a missing, broken or future cookie on an older sign-in", () => {
    const signedIn = claims(60 * MINUTE)
    for (const cookie of [undefined, "", "abc", String(NOW + MINUTE)]) {
      expect(isAdminSessionExpired(signedIn, cookie, NOW)).toBe(true)
    }
  })

  it("rejects a session past the maximum age even while in use", () => {
    const signedIn = claims(ADMIN_MAX_MS + 1000)
    expect(isAdminSessionExpired(signedIn, String(NOW), NOW)).toBe(true)
  })
})
