import { type ReactNode, useState } from "react"
import { Text, TextInput, type TextInputProps, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = TextInputProps & {
  label?: string
  required?: boolean
  error?: string
  /** Fixed box shown before the field, e.g. "+91". */
  prefix?: string
  right?: ReactNode
  mono?: boolean
}

export function Input({
  label,
  required,
  error,
  prefix,
  right,
  mono,
  style,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [focused, setFocused] = useState(false)
  const borderColor = error
    ? colors.destructive
    : focused
      ? colors.primary
      : colors.border

  return (
    <View style={styles.wrap}>
      {label && (
        <Text style={styles.label}>
          {label}
          {required && <Text style={{ color: colors.primary }}>*</Text>}
        </Text>
      )}
      <View style={styles.row}>
        {prefix && (
          <View style={[styles.prefix, { borderColor }]}>
            <Text style={styles.prefixText}>{prefix}</Text>
          </View>
        )}
        <View style={[styles.field, { borderColor }]}>
          <TextInput
            placeholderTextColor={colors.placeholder}
            cursorColor={colors.primary}
            selectionColor={colors.border}
            onFocus={(e) => {
              setFocused(true)
              onFocus?.(e)
            }}
            onBlur={(e) => {
              setFocused(false)
              onBlur?.(e)
            }}
            style={[styles.input, mono && styles.mono, style]}
            {...rest}
          />
          {right}
        </View>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 8 },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  row: { flexDirection: "row", gap: 8 },
  prefix: {
    minHeight: 50,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: colors.blush,
    justifyContent: "center",
  },
  prefixText: {
    fontFamily: fonts.mono,
    fontSize: 15,
    color: colors.foreground,
  },
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
    paddingVertical: 12,
  },
  mono: { fontFamily: fonts.mono, letterSpacing: 0.5 },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
}))
