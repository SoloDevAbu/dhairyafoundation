// Shared types for the admin dashboard cards.

export type Tone = "primary" | "tertiary" | "success" | "warning" | "neutral"

export type KpiIcon =
  | "users"
  | "clipboard"
  | "asterisk"
  | "phone"
  | "circle-check"
  | "device-mobile"
  | "truck"
  | "shield"
  | "arrows"
  | "currency"
  | "file-plus"
  | "file-search"
  | "user-dollar"
  | "building-bank"
  | "wallet"

export type Kpi = {
  label: string
  value: string
  note: string
  /** Optional icon tile on the right. */
  icon?: KpiIcon
  /** Colour of the icon tile (defaults to the note colour). */
  iconTone?: Tone
  /** Colour of the note line. */
  noteTone: Tone
  /** Colour the value itself (urgent or headline metrics). */
  valueTone?: Tone
  /** Render the value in the monospace face (ledgers, amounts). */
  mono?: boolean
}

export type StatusCount = { label: string; count: number; tone: Tone }
