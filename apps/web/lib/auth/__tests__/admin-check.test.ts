import type { SessionContext } from "@workspace/shared"
import { describe, expect, it } from "vitest"

import { checkAdmin } from "../admin-check"

function context(
  role: SessionContext["role"],
  account_status: SessionContext["account_status"]
): SessionContext {
  return {
    role,
    account_status,
    rider: null,
    profile: {
      id: "00000000-0000-4000-8000-000000000001",
      full_name: "Test User",
      email: "test@example.com",
      phone: null,
      avatar_url: null,
      role,
      account_status,
      status_reason: null,
      city: null,
      emergency_contact_phone: null,
      ride_updates_enabled: true,
      blood_alert_opt_in: true,
      created_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
    },
  }
}

describe("checkAdmin", () => {
  it("rejects a signed-out visitor", () => {
    expect(checkAdmin({ status: "signed-out" })).toEqual({
      ok: false,
      reason: "signed-out",
    })
  })

  it("rejects a session whose profile could not be read", () => {
    expect(checkAdmin({ status: "error", code: "NOT_FOUND" })).toEqual({
      ok: false,
      reason: "forbidden",
    })
  })

  it("rejects a normal user", () => {
    const result = checkAdmin({
      status: "ok",
      context: context("user", "active"),
    })
    expect(result).toEqual({ ok: false, reason: "forbidden" })
  })

  it("rejects a suspended admin", () => {
    const result = checkAdmin({
      status: "ok",
      context: context("admin", "suspended"),
    })
    expect(result).toEqual({ ok: false, reason: "forbidden" })
  })

  it("accepts an active admin", () => {
    const admin = context("admin", "active")
    expect(checkAdmin({ status: "ok", context: admin })).toEqual({
      ok: true,
      context: admin,
    })
  })
})
