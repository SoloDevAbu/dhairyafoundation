import { Check, ChevronDown } from "lucide-react-native"
import { useState } from "react"
import { Modal, Pressable, ScrollView, Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props<T extends string> = {
  label?: string
  value?: T
  options: readonly T[]
  labels?: Partial<Record<T, string>>
  placeholder?: string
  onChange: (value: T) => void
  error?: string
}

/** Dropdown field: opens a list of options in a dialog. */
export function Select<T extends string>({
  label,
  value,
  options,
  labels,
  placeholder = "Select",
  onChange,
  error,
}: Props<T>) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const text = value ? (labels?.[value] ?? value) : placeholder

  return (
    <View style={styles.wrap}>
      {label && <Text style={styles.label}>{label}</Text>}
      <PressableArea
        onPress={() => setOpen(true)}
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityValue={{ text }}
        style={[styles.field, error && styles.fieldError]}
      >
        <Text style={[styles.value, !value && styles.placeholder]}>{text}</Text>
        <ChevronDown size={18} color={colors.mutedForeground} />
      </PressableArea>
      {error && <Text style={styles.error}>{error}</Text>}

      <Modal
        visible={open}
        transparent
        onRequestClose={() => setOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet}>
            {label && <Text style={styles.title}>{label}</Text>}
            <ScrollView>
              {options.map((o) => {
                const active = o === value
                return (
                  <PressableArea
                    key={o}
                    onPress={() => {
                      onChange(o)
                      setOpen(false)
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    style={styles.option}
                  >
                    <Text style={[styles.optionText, active && styles.active]}>
                      {labels?.[o] ?? o}
                    </Text>
                    {active && <Check size={18} color={colors.primary} />}
                  </PressableArea>
                )
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 8 },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  field: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  fieldError: { borderColor: colors.destructive },
  value: { fontFamily: fonts.body, fontSize: 16, color: colors.foreground },
  placeholder: { color: colors.mutedForeground },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "center",
    padding: 24,
  },
  sheet: {
    maxHeight: "70%",
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    paddingVertical: 12,
  },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  option: {
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionText: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
  },
  active: { fontFamily: fonts.bodySemi, color: colors.primary },
}))
