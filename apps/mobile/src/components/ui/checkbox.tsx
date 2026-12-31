import { Check } from "lucide-react-native"
import type { ReactNode } from "react"
import { Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  error?: string
}

export function Checkbox({ checked, onChange, label, error }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.wrap}>
      <PressableArea
        onPress={() => onChange(!checked)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        style={styles.row}
      >
        <View
          style={[
            styles.box,
            error && !checked && styles.boxError,
            checked && styles.boxChecked,
          ]}
        >
          {checked && (
            <Check size={14} color={colors.primaryForeground} strokeWidth={3} />
          )}
        </View>
        <Text style={styles.label}>{label}</Text>
      </PressableArea>
      {error && !checked && <Text style={styles.error}>{error}</Text>}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 4 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    minHeight: 44,
    paddingVertical: 4,
  },
  box: {
    width: 22,
    height: 22,
    marginTop: 1,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  boxError: { borderColor: colors.destructive },
  boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  label: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
    marginLeft: 32,
  },
}))
