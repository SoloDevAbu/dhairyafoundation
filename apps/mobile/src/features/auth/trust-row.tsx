import { Check } from "lucide-react-native"
import { Text, View } from "react-native"

import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const items = ["Verified Drivers", "Live Tracking", "24/7 Support"]

export function TrustRow() {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.row}>
      {items.map((item) => (
        <View key={item} style={styles.item}>
          <Check size={14} color={colors.success} strokeWidth={3} />
          <Text style={styles.text}>{item}</Text>
        </View>
      ))}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: 16,
    rowGap: 8,
  },
  item: { flexDirection: "row", alignItems: "center", gap: 4 },
  text: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.mutedForeground,
  },
}))
