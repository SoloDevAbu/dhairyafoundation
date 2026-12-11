import { type ComponentRef, useRef } from "react"
import { Text, TextInput, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = {
  length: number
  value: string
  onChange: (v: string) => void
  error?: boolean
  onDone?: (code: string) => void
}

/** Row of OTP boxes backed by one hidden input. */
export function OtpCells({ length, value, onChange, error, onDone }: Props) {
  const styles = useStyles()
  const ref = useRef<ComponentRef<typeof TextInput>>(null)

  return (
    <PressableArea
      onPress={() => ref.current?.focus()}
      accessibilityLabel="One-time code"
    >
      <View style={styles.row}>
        {Array.from({ length }, (_, i) => (
          <Cell
            key={i}
            char={value[i]}
            active={i === Math.min(value.length, length - 1)}
            error={error}
          />
        ))}
      </View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => {
          const digits = t.replace(/\D/g, "").slice(0, length)
          onChange(digits)
          if (digits.length === length) onDone?.(digits)
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus
        caretHidden
        style={styles.hidden}
      />
    </PressableArea>
  )
}

function Cell({
  char,
  active,
  error,
}: {
  char?: string
  active: boolean
  error?: boolean
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const borderColor = error
    ? colors.destructive
    : active || char
      ? colors.primary
      : colors.border

  return (
    <View style={[styles.cell, { borderColor, borderWidth: active ? 2 : 1 }]}>
      <Text style={styles.digit}>{char ?? ""}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  cell: {
    flex: 1,
    aspectRatio: 0.9,
    maxWidth: 56,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  digit: { fontFamily: fonts.mono, fontSize: 22, color: colors.foreground },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
}))
