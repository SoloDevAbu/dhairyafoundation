import * as SystemUI from "expo-system-ui"
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
} from "react"
import { Appearance, StyleSheet, useColorScheme } from "react-native"

import { useProfile } from "@/features/profile/profile-context"
import { type Colors, darkColors, lightColors } from "@/lib/theme"

type Scheme = "light" | "dark"
type ThemeValue = { scheme: Scheme; colors: Colors }

const ThemeContext = createContext<ThemeValue>({
  scheme: "light",
  colors: lightColors,
})

/**
 * Applies the Settings choice (Light / Dark / Automatic) app-wide.
 * Automatic follows the phone and updates live when the phone changes.
 * Native UI (Alert dialogs, Switch, keyboard) follows too via Appearance.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { settings } = useProfile()
  const mode = settings.themeMode

  useEffect(() => {
    Appearance.setColorScheme(mode === "system" ? "unspecified" : mode)
  }, [mode])

  const system = useColorScheme()
  const scheme: Scheme =
    mode === "system" ? (system === "dark" ? "dark" : "light") : mode

  const value = useMemo<ThemeValue>(
    () => ({ scheme, colors: scheme === "dark" ? darkColors : lightColors }),
    [scheme]
  )

  // Window background behind screens (no white flash during transitions).
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(value.colors.background).catch(
      () => undefined
    )
  }, [value.colors.background])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}

/**
 * Theme-aware StyleSheet: `const useStyles = makeStyles((colors) => ({ ... }))`
 * at module level, then `const styles = useStyles()` inside the component.
 * One stylesheet is created per palette and reused.
 */
type StylesBase = Parameters<typeof StyleSheet.create>[0]

export function makeStyles<S extends StylesBase>(
  factory: (colors: Colors) => S & StylesBase
) {
  const cache = new Map<Colors, Readonly<S>>()
  return function useStyles(): Readonly<S> {
    const { colors } = useTheme()
    const cached = cache.get(colors)
    if (cached) return cached
    const styles = StyleSheet.create(factory(colors))
    cache.set(colors, styles)
    return styles
  }
}
