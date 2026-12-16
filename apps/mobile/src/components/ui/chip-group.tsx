import { Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

type Props<T extends string> = {
  options: readonly T[]
  value?: T
  onChange: (value: T) => void
  /** Chips per row. */
  columns?: number
  labels?: Partial<Record<T, string>>
  error?: boolean
  accessibilityLabel?: string
}

/** Single-choice grid of chips (blood group, ambulance type…). */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  columns = 4,
  labels,
  error,
  accessibilityLabel,
}: Props<T>) {
  const styles = useStyles()
  return (
    <View
      style={styles.grid}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((o) => {
        const active = o === value
        return (
          <PressableArea
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[
              styles.chip,
              { width: `${100 / columns - 2}%` },
              error && styles.chipError,
              active && styles.chipActive,
            ]}
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {labels?.[o] ?? o}
            </Text>
          </PressableArea>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  chip: {
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipError: { borderColor: colors.destructive },
  chipActive: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: colors.background,
  },
  label: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
    textAlign: "center",
  },
  labelActive: { color: colors.primary },
}))
