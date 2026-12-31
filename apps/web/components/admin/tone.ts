import type { Tone } from "@/lib/admin-dashboard-content"

/** Icon tile / chip: tinted background, matching ring and foreground. */
export const TONE_SOFT: Record<Tone, string> = {
  primary: "bg-primary/10 text-primary ring-1 ring-primary/20",
  tertiary:
    "bg-tertiary/10 text-tertiary ring-1 ring-tertiary/20 dark:text-tertiary-container",
  success: "bg-success/10 text-success ring-1 ring-success/20",
  warning: "bg-warning/10 text-warning ring-1 ring-warning/25",
  neutral: "bg-muted text-muted-foreground ring-1 ring-border",
}

/** Foreground-only colour (notes, values). */
export const TONE_TEXT: Record<Tone, string> = {
  primary: "text-primary",
  tertiary: "text-tertiary dark:text-tertiary-container",
  success: "text-success",
  warning: "text-warning",
  neutral: "text-muted-foreground",
}

/** Solid fill (bars, dots). */
export const TONE_FILL: Record<Tone, string> = {
  primary: "bg-primary",
  tertiary: "bg-tertiary",
  success: "bg-success",
  warning: "bg-warning",
  neutral: "bg-outline",
}
