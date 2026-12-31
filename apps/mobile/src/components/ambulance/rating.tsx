import { Star } from "lucide-react-native"
import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** "★ 4.8 (18)" or a "New" pill when the driver has no reviews yet. */
export function Rating({
  average,
  count,
}: {
  average: number | null
  count: number
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  if (average === null || count === 0) {
    return (
      <View style={styles.newPill}>
        <Text style={styles.newText}>New</Text>
      </View>
    )
  }
  return (
    <View
      style={styles.row}
      accessibilityLabel={`Rated ${average.toFixed(1)} from ${count} reviews`}
    >
      <Star size={14} color={colors.warning} fill={colors.warning} />
      <Text style={styles.value}>{average.toFixed(1)}</Text>
      <Text style={styles.count}>({count})</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  value: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.foreground },
  count: { fontFamily: fonts.body, fontSize: 13, color: colors.mutedForeground },
  newPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.successSoft,
  },
  newText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.successText },
}))
