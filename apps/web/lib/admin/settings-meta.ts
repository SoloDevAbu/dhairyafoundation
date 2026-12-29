/**
 * Service settings (`service_settings`): labels, units and limits for the
 * admin form. Limits mirror `admin_update_service_settings`. Money is stored
 * in paise, distance in metres and time in seconds; the form shows ₹, km and
 * minutes and converts back to whole stored units.
 */
import type { AdminUpdateServiceSettingsInput } from "@workspace/shared"

export type SettingKey = keyof AdminUpdateServiceSettingsInput
export type SettingValue = string | number | boolean | number[] | null
export type SettingsValues = Record<SettingKey, SettingValue>

type Base = { key: SettingKey; label: string; hint?: string }

export type NumberField = Base & {
  kind: "number"
  /** Stored value = shown value × scale (₹ → paise is 100). */
  scale: number
  prefix?: string
  unit?: string
  /** Limits in stored units. */
  min: number
  max: number
  /** The stored value may have decimals. */
  decimal?: boolean
}

export type SettingField =
  | NumberField
  | (Base & { kind: "choice"; unit: string; options: number[] })
  | (Base & { kind: "text"; min: number; max: number; optional?: boolean })
  | (Base & { kind: "phone" | "pan" | "amounts" | "switch" })

export type SettingsSection = {
  id: string
  title: string
  description: string
  /** Shown before saving: what the change does. */
  effect: string
  fields: SettingField[]
}

const paise = { kind: "number", scale: 100, prefix: "₹" } as const
const minutes = { kind: "number", scale: 60, unit: "minutes" } as const
const seconds = { kind: "number", scale: 1, unit: "seconds" } as const
const km = { kind: "number", scale: 1000, unit: "km" } as const

export const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    id: "general",
    title: "General",
    description: "NGO details and blood alerts.",
    effect: "The change applies right away.",
    fields: [
      {
        key: "city_name",
        label: "Main city",
        kind: "text",
        min: 2,
        max: 100,
        hint: "Cities for ambulance requests are managed in Service Cities.",
      },
      {
        key: "emergency_phone",
        label: "Emergency phone",
        kind: "phone",
        hint: "Saved on the server. The website and app still show their own built-in helpline.",
      },
      {
        key: "auto_broadcast_blood_requests",
        label: "Alert donors automatically",
        kind: "switch",
        hint: "Emergency blood requests are sent to matching donors without an admin.",
      },
    ],
  },
  {
    id: "commission",
    title: "Driver Commission",
    description: "What drivers owe the NGO on cash trips.",
    effect:
      "A new commission rate applies to new bookings only. A new unpaid trip limit applies right away and can block or unblock drivers.",
    fields: [
      {
        key: "commission_rate_bps",
        label: "Commission",
        kind: "number",
        scale: 100,
        unit: "%",
        min: 0,
        max: 5000,
        hint: "Share of the fare, 0 to 50%.",
      },
      {
        key: "max_unpaid_cash_rides",
        label: "Unpaid cash trips allowed",
        kind: "number",
        scale: 1,
        unit: "trips",
        min: 1,
        max: 100,
        hint: "At this number the driver is blocked until the commission is paid.",
      },
    ],
  },
  {
    id: "requests",
    title: "Ambulance Requests",
    description: "Rules for new requests in the app.",
    effect: "The change applies to new requests.",
    fields: [
      {
        key: "request_expiry_seconds",
        label: "Request stays open for",
        ...minutes,
        min: 60,
        max: 86400,
        hint: "After this time, drivers can no longer answer.",
      },
      {
        key: "request_rate_limit_max",
        label: "Requests allowed per user",
        kind: "number",
        scale: 1,
        unit: "requests",
        min: 1,
        max: 100,
      },
      {
        key: "request_rate_limit_window_seconds",
        label: "Counted over",
        ...minutes,
        min: 60,
        max: 3600,
        hint: "The per-user limit starts again after this time.",
      },
    ],
  },
  {
    id: "scheduling",
    title: "Booking Schedule",
    description: "How free times are worked out for each driver. India time.",
    effect: "Confirmed bookings stay as they are. New free times change.",
    fields: [
      {
        key: "calendar_horizon_days",
        label: "Book up to",
        kind: "number",
        scale: 1,
        unit: "days ahead",
        min: 1,
        max: 90,
      },
      {
        key: "slot_grid_minutes",
        label: "Start times every",
        kind: "choice",
        unit: "minutes",
        options: [5, 10, 15, 20, 30, 45, 60, 90, 120],
      },
      {
        key: "turnaround_minutes",
        label: "Gap between trips",
        kind: "number",
        scale: 1,
        unit: "minutes",
        min: 0,
        max: 240,
      },
      {
        key: "earliest_pickup_departure_minutes",
        label: "Driver can start going to pickup",
        kind: "number",
        scale: 1,
        unit: "minutes before",
        min: 0,
        max: 360,
      },
      {
        key: "planning_speed_kmh",
        label: "Average speed for planning",
        kind: "number",
        scale: 1,
        unit: "km/h",
        min: 0.01,
        max: 200,
        decimal: true,
      },
    ],
  },
  {
    id: "location",
    title: "Driver Location",
    description: "How often a driver's location is updated.",
    effect: "Faster updates use more phone battery.",
    fields: [
      {
        key: "active_ride_location_interval_seconds",
        label: "Update during a trip every",
        ...seconds,
        min: 3,
        max: 60,
      },
      {
        key: "idle_location_interval_seconds",
        label: "Update when free every",
        ...seconds,
        min: 5,
        max: 120,
      },
      {
        key: "location_stale_seconds",
        label: "Location is old after",
        ...seconds,
        min: 20,
        max: 300,
      },
    ],
  },
  {
    id: "donations",
    title: "Donations & 80G",
    description: "Amounts on the donate page and details on receipts.",
    effect: "The change shows on the donate page and on receipts.",
    fields: [
      {
        key: "donation_preset_amounts_paise",
        label: "Suggested amounts (₹)",
        kind: "amounts",
        hint: "1 to 10 amounts with commas between them, for example 500, 1000, 2500.",
      },
      {
        key: "ngo_80g_registration_number",
        label: "80G registration number",
        kind: "text",
        min: 0,
        max: 100,
        optional: true,
      },
      { key: "ngo_pan", label: "NGO PAN", kind: "pan", hint: "Optional." },
    ],
  },
  {
    id: "legacy",
    title: "Old Booking System",
    description:
      "Used only by the old booking system. In the new system each driver sets their own ₹/km rate.",
    effect: "Only new bookings in the old system change.",
    fields: [
      {
        key: "per_km_rate_paise",
        label: "Rate per km",
        ...paise,
        min: 0,
        max: 1000000,
      },
      {
        key: "base_fare_paise",
        label: "Base fare",
        ...paise,
        min: 0,
        max: 1000000,
      },
      {
        key: "minimum_fare_paise",
        label: "Minimum fare",
        ...paise,
        min: 0,
        max: 1000000,
      },
      {
        key: "road_distance_multiplier",
        label: "Road distance multiplier",
        kind: "number",
        scale: 1,
        unit: "×",
        min: 1,
        max: 3,
        decimal: true,
        hint: "Turns straight-line distance into road distance.",
      },
      {
        key: "service_radius_meters",
        label: "Service radius",
        ...km,
        min: 1000,
        max: 200000,
      },
      {
        key: "initial_matching_radius_meters",
        label: "First search radius",
        ...km,
        min: 500,
        max: 200000,
      },
      {
        key: "max_matching_radius_meters",
        label: "Largest search radius",
        ...km,
        min: 500,
        max: 200000,
      },
      {
        key: "offer_batch_size",
        label: "Drivers asked at a time",
        kind: "number",
        scale: 1,
        unit: "drivers",
        min: 1,
        max: 20,
      },
      {
        key: "max_offer_waves",
        label: "Search rounds",
        kind: "number",
        scale: 1,
        unit: "rounds",
        min: 1,
        max: 10,
      },
      {
        key: "offer_timeout_seconds",
        label: "Driver must answer within",
        ...seconds,
        min: 15,
        max: 300,
      },
    ],
  },
]

export const INTAKE_OPTIONS = [
  {
    value: "v2",
    label: "New system",
    description:
      "Users send a request, drivers in the city answer, and the user picks one. The current app needs this.",
  },
  {
    value: "paused",
    label: "Paused",
    description:
      "Nobody can send a new request or booking. Trips already booked continue.",
  },
  {
    value: "legacy",
    label: "Old system",
    description:
      "Only the old automatic booking works. New requests from the current app are refused.",
  },
] as const

export const intakeLabel = (mode: string) =>
  INTAKE_OPTIONS.find((o) => o.value === mode)?.label ?? mode

const NUMBER = /^\d+(\.\d+)?$/
const trimNumber = (value: number) => String(Number(value.toFixed(4)))

/** Stored value → text in the form box. */
export function toInput(field: SettingField, value: SettingValue): string {
  if (field.kind === "switch") return value ? "on" : "off"
  if (value === null || value === undefined) return ""
  if (field.kind === "number") return trimNumber(Number(value) / field.scale)
  if (field.kind === "amounts")
    return (value as number[]).map((p) => trimNumber(p / 100)).join(", ")
  return String(value)
}

/** Text in the form box → stored value, or a message for the admin. */
export function parseInput(
  field: SettingField,
  input: string
): { value: SettingValue } | { error: string } {
  const text = input.trim()
  switch (field.kind) {
    case "switch":
      return { value: text === "on" }
    case "choice":
      return { value: Number(text) }
    case "number": {
      if (!NUMBER.test(text)) return { error: "Enter a number." }
      const raw = Number(text) * field.scale
      if (raw < field.min || raw > field.max)
        return {
          error: `Enter ${trimNumber(field.min / field.scale)} to ${trimNumber(field.max / field.scale)}.`,
        }
      if (field.decimal) return { value: Number(raw.toFixed(2)) }
      const whole = Math.round(raw)
      if (Math.abs(raw - whole) > 1e-6)
        return {
          error:
            field.scale === 1 ? "Use a whole number." : "Too many decimals.",
        }
      return { value: whole }
    }
    case "text":
      if (!text && field.optional) return { value: null }
      if (text.length < field.min)
        return { error: `Enter at least ${field.min} characters.` }
      if (text.length > field.max)
        return { error: `Use ${field.max} characters or fewer.` }
      return { value: text }
    case "phone": {
      const compact = text.replace(/[\s()-]/g, "")
      const phone = /^[6-9]\d{9}$/.test(compact) ? `+91${compact}` : compact
      return /^\+[1-9]\d{7,14}$/.test(phone)
        ? { value: phone }
        : { error: "Enter a phone number with country code, e.g. +91…" }
    }
    case "pan": {
      const pan = text.toUpperCase()
      if (!pan) return { value: null }
      return /^[A-Z]{5}\d{4}[A-Z]$/.test(pan)
        ? { value: pan }
        : { error: "Enter a valid PAN, e.g. ABCDE1234F." }
    }
    case "amounts": {
      const parts = text
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
      if (parts.length < 1 || parts.length > 10)
        return { error: "Enter 1 to 10 amounts." }
      if (parts.some((p) => !/^\d+$/.test(p)))
        return { error: "Use whole rupees with commas between amounts." }
      const amounts = parts.map((p) => Number(p) * 100)
      return amounts.every((a) => a >= 100 && a <= 100_000_000)
        ? { value: amounts }
        : { error: "Each amount must be ₹1 to ₹10,00,000." }
    }
  }
}

const inr = (value: number) =>
  `₹${(value / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

/** Stored value in words, for the confirm list and the activity log. */
export function showSetting(field: SettingField, value: SettingValue): string {
  if (field.kind === "switch") return value ? "On" : "Off"
  if (value === null || value === undefined || value === "") return "Not set"
  if (field.kind === "amounts") return (value as number[]).map(inr).join(", ")
  if (field.kind === "choice") return `${value} ${field.unit}`
  if (field.kind !== "number") return String(value)
  const shown = trimNumber(Number(value) / field.scale)
  if (field.prefix) return inr(Number(value))
  return field.unit === "%" || field.unit === "×"
    ? `${shown}${field.unit}`
    : `${shown} ${field.unit ?? ""}`.trim()
}

export const SETTING_FIELDS = new Map<string, SettingField>(
  SETTINGS_SECTIONS.flatMap((s) => s.fields).map((f) => [f.key, f])
)

export type SettingChange = {
  field: SettingField
  before: SettingValue
  after: SettingValue
}

/**
 * Checks the edited boxes of one section. Returns the real changes, or the
 * error for each box. Limits that depend on another field use the saved value
 * when that field was not edited.
 */
export function readChanges(
  section: SettingsSection,
  saved: SettingsValues,
  edits: Partial<Record<SettingKey, string>>
): { changes: SettingChange[]; errors: Partial<Record<SettingKey, string>> } {
  const errors: Partial<Record<SettingKey, string>> = {}
  const changes: SettingChange[] = []
  const merged: SettingsValues = { ...saved }

  for (const field of section.fields) {
    const input = edits[field.key]
    if (input === undefined || input === toInput(field, saved[field.key]))
      continue
    const parsed = parseInput(field, input)
    if ("error" in parsed) {
      errors[field.key] = parsed.error
      continue
    }
    merged[field.key] = parsed.value
    if (JSON.stringify(parsed.value) !== JSON.stringify(saved[field.key]))
      changes.push({ field, before: saved[field.key], after: parsed.value })
  }

  const notMoreThan = (small: SettingKey, big: SettingKey, message: string) => {
    if (errors[small] || errors[big]) return
    if (Number(merged[small]) <= Number(merged[big])) return
    if (section.fields.some((f) => f.key === small)) errors[small] = message
  }
  notMoreThan(
    "active_ride_location_interval_seconds",
    "idle_location_interval_seconds",
    "Can't be more than the update time when free."
  )
  notMoreThan(
    "initial_matching_radius_meters",
    "max_matching_radius_meters",
    "Can't be more than the largest search radius."
  )
  notMoreThan(
    "max_matching_radius_meters",
    "service_radius_meters",
    "Can't be more than the service radius."
  )
  return { changes, errors }
}
