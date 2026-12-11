/**
 * Brand tokens, copied from packages/ui/src/styles/globals.css (website = source of truth).
 * See docs/mobile-ui.md before changing. Screens read colours through
 * `useTheme()` / `makeStyles()` from `lib/theme-provider.tsx`, never directly.
 */
export const lightColors = {
  primary: "#b91c1c",
  primaryForeground: "#ffffff",
  background: "#fff8f7",
  blush: "#fff0ee",
  secondary: "#ffedea",
  card: "#ffffff",
  foreground: "#231918",
  mutedForeground: "#534341",
  border: "#f3d6d2",
  destructive: "#ba1a1a",
  success: "#16a34a",
  warning: "#f59e0b",
  placeholder: "#9c8a87",
  /** Dim layer behind dialogs. */
  overlay: "rgba(0,0,0,0.4)",
  mapCircleStroke: "rgba(185,28,28,0.25)",
  mapCircleFill: "rgba(185,28,28,0.05)",
}

export type Colors = { [K in keyof typeof lightColors]: string }

/** Website `.dark` tokens (oklch in globals.css) converted to hex. */
export const darkColors: Colors = {
  primary: "#de3b3d",
  primaryForeground: "#fcfcfc",
  background: "#130e0e",
  blush: "#1b1414",
  secondary: "#2d2020",
  card: "#1d1716",
  foreground: "#f8f4f4",
  mutedForeground: "#b1a09f",
  border: "rgba(255,255,255,0.12)",
  destructive: "#f14d4c",
  success: "#51b67a",
  warning: "#f59e0b",
  placeholder: "#8a7877",
  overlay: "rgba(0,0,0,0.6)",
  mapCircleStroke: "rgba(222,59,61,0.35)",
  mapCircleFill: "rgba(222,59,61,0.10)",
}

export const radius = { sm: 8, md: 12, lg: 16, full: 999 } as const

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const

export const fonts = {
  title: "InstrumentSans_700Bold",
  titleSemi: "InstrumentSans_600SemiBold",
  body: "RedHatText_400Regular",
  bodyMedium: "RedHatText_500Medium",
  bodySemi: "RedHatText_600SemiBold",
  mono: "RedHatMono_500Medium",
} as const

/** Shared animation timings so every screen moves the same way. */
export const motion = {
  fast: 180,
  base: 280,
  slow: 420,
  stagger: 70,
  spring: { damping: 18, stiffness: 220, mass: 0.6 },
} as const
