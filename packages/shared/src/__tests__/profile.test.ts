import { describe, expect, it } from "vitest"
import {
  adminUpdateAccountStatusSchema,
  profileUpdateSchema,
  sessionContextSchema,
} from "../schemas/profile"

const VALID_UUID = "11111111-1111-4111-8111-111111111111"

describe("profileUpdateSchema", () => {
  it("accepts valid editable profile fields", () => {
    expect(profileUpdateSchema.parse({ full_name: "  Aarav Sharma  " })).toEqual({
      full_name: "Aarav Sharma",
    })
    expect(
      profileUpdateSchema.safeParse({
        avatar_url: `${VALID_UUID}/avatar.png`,
        blood_alert_opt_in: false,
      }).success,
    ).toBe(true)
    expect(profileUpdateSchema.safeParse({ avatar_url: null }).success).toBe(true)
  })

  it("rejects empty payloads and protected/unknown fields", () => {
    expect(profileUpdateSchema.safeParse({}).success).toBe(false)
    expect(profileUpdateSchema.safeParse({ full_name: "   " }).success).toBe(false)
    expect(
      profileUpdateSchema.safeParse({ full_name: "Test", role: "admin" }).success,
    ).toBe(false)
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Test",
        account_status: "active",
      }).success,
    ).toBe(false)
  })
})

describe("adminUpdateAccountStatusSchema", () => {
  it("requires a reason for suspended or deactivated status", () => {
    expect(
      adminUpdateAccountStatusSchema.safeParse({
        target_user_id: VALID_UUID,
        status: "suspended",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateAccountStatusSchema.safeParse({
        target_user_id: VALID_UUID,
        status: "deactivated",
        reason: "  ",
      }).success,
    ).toBe(false)

    expect(
      adminUpdateAccountStatusSchema.safeParse({
        target_user_id: VALID_UUID,
        status: "suspended",
        reason: "Repeated policy violation",
      }).success,
    ).toBe(true)
  })

  it("allows reactivating without a reason", () => {
    expect(
      adminUpdateAccountStatusSchema.safeParse({
        target_user_id: VALID_UUID,
        status: "active",
      }).success,
    ).toBe(true)
  })
})

describe("sessionContextSchema", () => {
  it("parses valid session context payloads with and without rider", () => {
    const baseProfile = {
      id: VALID_UUID,
      full_name: "Priya Das",
      email: "priya@example.com",
      phone: "+919876543210",
      avatar_url: null,
      role: "user" as const,
      account_status: "active" as const,
      status_reason: null,
      blood_alert_opt_in: true,
      city: null,
      emergency_contact_phone: null,
      ride_updates_enabled: true,
      created_at: "2026-12-08T00:00:00Z",
      updated_at: "2026-12-08T00:00:00Z",
    }

    expect(
      sessionContextSchema.safeParse({
        profile: baseProfile,
        account_status: "active",
        role: "user",
        rider: null,
      }).success,
    ).toBe(true)

    expect(
      sessionContextSchema.safeParse({
        profile: baseProfile,
        account_status: "active",
        role: "user",
        rider: {
          id: VALID_UUID,
          approval_status: "approved",
          is_online: true,
          unpaid_cash_rides_count: 2,
          commission_due_paise: 600,
          online_earnings_payable_paise: 14700,
          is_dues_blocked: false,
          last_commission_settled_at: "2026-12-10T00:00:00Z",
          vehicle_number: "AS11AB1234",
          vehicle_type: "basic_life_support",
        },
      }).success,
    ).toBe(true)

    expect(
      sessionContextSchema.safeParse({
        profile: baseProfile,
        account_status: "active",
        role: "user",
        rider: {
          id: VALID_UUID,
          approval_status: "pending",
          is_online: false,
          unpaid_cash_rides_count: 2,
          commission_due_paise: 600,
          online_earnings_payable_paise: 14700,
          is_dues_blocked: false,
          last_commission_settled_at: "2026-12-10T00:00:00Z",
          vehicle_number: null,
          vehicle_type: null,
        },
      }).success,
    ).toBe(true)
  })
})
