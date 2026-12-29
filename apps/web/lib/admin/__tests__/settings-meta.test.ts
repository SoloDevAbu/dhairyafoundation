import { describe, expect, it } from "vitest"

import { adminUpdateServiceSettingsSchema } from "@workspace/shared"

import {
  parseInput,
  readChanges,
  SETTING_FIELDS,
  SETTINGS_SECTIONS,
  showSetting,
  toInput,
  type SettingsValues,
} from "../settings-meta"

const saved = {
  city_name: "Silchar",
  emergency_phone: "+919800000001",
  auto_broadcast_blood_requests: true,
  commission_rate_bps: 200,
  max_unpaid_cash_rides: 5,
  request_expiry_seconds: 900,
  request_rate_limit_max: 10,
  request_rate_limit_window_seconds: 600,
  calendar_horizon_days: 30,
  slot_grid_minutes: 30,
  turnaround_minutes: 30,
  earliest_pickup_departure_minutes: 60,
  planning_speed_kmh: 40,
  active_ride_location_interval_seconds: 10,
  idle_location_interval_seconds: 20,
  location_stale_seconds: 60,
  donation_preset_amounts_paise: [50000, 100000],
  ngo_80g_registration_number: null,
  ngo_pan: null,
  per_km_rate_paise: 1000,
  base_fare_paise: 0,
  minimum_fare_paise: 0,
  road_distance_multiplier: 1.25,
  service_radius_meters: 25000,
  initial_matching_radius_meters: 5000,
  max_matching_radius_meters: 15000,
  offer_batch_size: 3,
  max_offer_waves: 3,
  offer_timeout_seconds: 45,
} as unknown as SettingsValues

const field = (key: string) => SETTING_FIELDS.get(key)!
const section = (id: string) => SETTINGS_SECTIONS.find((s) => s.id === id)!

describe("settings form", () => {
  it("covers every backend setting except the mode and time zone", () => {
    const backend = Object.keys(adminUpdateServiceSettingsSchema.shape)
    expect(backend.filter((k) => !SETTING_FIELDS.has(k)).sort()).toEqual([
      "calendar_timezone",
      "intake_mode",
    ])
  })

  it("round-trips every saved value without a change", () => {
    for (const f of SETTING_FIELDS.values())
      expect(parseInput(f, toInput(f, saved[f.key]))).toEqual({
        value: saved[f.key],
      })
  })

  it("converts %, minutes and rupees to stored units", () => {
    expect(parseInput(field("commission_rate_bps"), "2.5")).toEqual({
      value: 250,
    })
    expect(parseInput(field("request_expiry_seconds"), "20")).toEqual({
      value: 1200,
    })
    expect(
      parseInput(field("donation_preset_amounts_paise"), "500, 2500")
    ).toEqual({ value: [50000, 250000] })
  })

  it("accepts the limits of the shared schema and refuses values outside", () => {
    for (const f of SETTING_FIELDS.values()) {
      if (f.kind !== "number") continue
      for (const raw of [f.min, f.max]) {
        expect(parseInput(f, toInput(f, raw))).toEqual({ value: raw })
        expect(
          adminUpdateServiceSettingsSchema.safeParse({ [f.key]: raw }).success
        ).toBe(true)
      }
      expect(parseInput(f, String(f.max / f.scale + 1))).toHaveProperty("error")
    }
    expect(parseInput(field("commission_rate_bps"), "2.555")).toHaveProperty(
      "error"
    )
    expect(parseInput(field("max_unpaid_cash_rides"), "")).toHaveProperty(
      "error"
    )
  })

  it("offers only slot lengths the backend accepts", () => {
    const f = field("slot_grid_minutes")
    if (f.kind !== "choice") throw new Error("wrong kind")
    for (const option of f.options)
      expect(
        adminUpdateServiceSettingsSchema.safeParse({
          slot_grid_minutes: option,
        }).success
      ).toBe(true)
  })

  it("adds +91 to a local number", () => {
    expect(parseInput(field("emergency_phone"), "98000 00002")).toEqual({
      value: "+919800000002",
    })
  })

  it("returns only real changes", () => {
    const { changes, errors } = readChanges(section("commission"), saved, {
      commission_rate_bps: "2.0",
      max_unpaid_cash_rides: "8",
    })
    expect(errors).toEqual({})
    expect(changes.map((c) => [c.field.key, c.before, c.after])).toEqual([
      ["max_unpaid_cash_rides", 5, 8],
    ])
  })

  it("checks a field against the saved value of another", () => {
    const { errors } = readChanges(section("legacy"), saved, {
      max_matching_radius_meters: "30",
    })
    expect(errors.max_matching_radius_meters).toBeDefined()
  })

  it("shows values with their unit", () => {
    expect(showSetting(field("commission_rate_bps"), 250)).toBe("2.5%")
    expect(showSetting(field("per_km_rate_paise"), 1050)).toBe("₹10.5")
    expect(showSetting(field("ngo_pan"), null)).toBe("Not set")
  })
})
