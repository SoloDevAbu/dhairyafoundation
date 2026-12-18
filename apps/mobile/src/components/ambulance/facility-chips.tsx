import { Check } from "lucide-react-native"
import { Text, View } from "react-native"

import { FACILITY_LABELS } from "@/features/booking/catalog"
import type { FacilityCode } from "@/features/booking/types"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Verified facilities, each checked individually by the NGO. */
export function FacilityChips({
  facilities,
  max,
}: {
  facilities: FacilityCode[]
  /** Show at most this many, then "+N". */
  max?: number
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const shown = max ? facilities.slice(0, max) : facilities
  const rest = facilities.length - shown.length
  return (
    <View style={styles.row} accessibilityLabel="Verified facilities">
      {shown.map((f) => (
        <View key={f} style={styles.chip}>
          <Check size={12} color={colors.successText} strokeWidth={3} />
          <Text style={styles.text}>{FACILITY_LABELS[f]}</Text>
        </View>
      ))}
      {rest > 0 ? (
        <View style={styles.chip}>
          <Text style={styles.text}>+{rest}</Text>
        </View>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
  },
  text: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.foreground },
}))
