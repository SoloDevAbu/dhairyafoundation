import type { ReactNode } from "react"
import {
  ActivityIndicator,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { type Colors, fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Variant =
  "primary" | "success" | "soft" | "outline" | "secondary" | "ghost"

type Props = {
  label: string
  onPress: () => void
  variant?: Variant
  icon?: ReactNode
  loading?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading,
  disabled,
  style,
}: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const v = variants(colors)[variant]
  return (
    <PressableArea
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[styles.base, v.container, style]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text style={[styles.label, v.text]}>{label}</Text>
        </View>
      )}
    </PressableArea>
  )
}

const useStyles = makeStyles(() => ({
  base: {
    minHeight: 52,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontFamily: fonts.bodySemi, fontSize: 16 },
}))

const variantCache = new Map<
  Colors,
  Record<Variant, { container: ViewStyle; text: { color: string } }>
>()

/** Per-palette variant colours, built once per theme. */
function variants(colors: Colors) {
  let v = variantCache.get(colors)
  if (!v) {
    v = {
      primary: {
        container: { backgroundColor: colors.primary },
        text: { color: colors.primaryForeground },
      },
      success: {
        container: { backgroundColor: colors.successSolid },
        text: { color: colors.primaryForeground },
      },
      // Light red: urgent but secondary (e.g. Emergency SOS next to Call).
      soft: {
        container: {
          backgroundColor: colors.secondary,
          borderWidth: 1,
          borderColor: colors.border,
        },
        text: { color: colors.primary },
      },
      outline: {
        container: {
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.primary,
        },
        text: { color: colors.primary },
      },
      secondary: {
        container: {
          backgroundColor: colors.secondary,
          borderWidth: 1,
          borderColor: colors.border,
        },
        text: { color: colors.foreground },
      },
      ghost: {
        container: { backgroundColor: "transparent" },
        text: { color: colors.primary },
      },
    }
    variantCache.set(colors, v)
  }
  return v
}
