import { Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

type Option<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}

/** Pill tabs; the selected option sits on a white surface. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: Props<T>) {
  const styles = useStyles()
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value
        return (
          <PressableArea
            key={o.value}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {o.label}
            </Text>
          </PressableArea>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  track: {
    flexDirection: "row",
    padding: 4,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
  },
  optionActive: { backgroundColor: colors.card, elevation: 1 },
  label: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  labelActive: { color: colors.primary, fontFamily: fonts.bodySemi },
}))
