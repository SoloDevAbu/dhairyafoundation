import { Text, View } from "react-native"

import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/** Pickup (green dot) → drop (dark square) rows joined by a line, like ride apps. */
export function RouteSummary({
  pickup,
  pickupDetail,
  drop,
  dropDetail,
  compact,
}: {
  pickup: string
  pickupDetail?: string
  drop: string
  dropDetail?: string
  compact?: boolean
}) {
  const styles = useStyles()
  return (
    <View style={styles.wrap}>
      <View style={styles.rail}>
        <View style={styles.dot} />
        <View style={styles.line} />
        <View style={styles.square} />
      </View>
      <View style={[styles.texts, compact && styles.textsCompact]}>
        <View>
          <Text style={styles.label}>Pickup</Text>
          <Text style={styles.value} numberOfLines={1}>
            {pickup}
          </Text>
          {pickupDetail && !compact ? (
            <Text style={styles.detail} numberOfLines={1}>
              {pickupDetail}
            </Text>
          ) : null}
        </View>
        <View>
          <Text style={styles.label}>Drop</Text>
          <Text style={styles.value} numberOfLines={1}>
            {drop}
          </Text>
          {dropDetail && !compact ? (
            <Text style={styles.detail} numberOfLines={1}>
              {dropDetail}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center", paddingVertical: 18, width: 12 },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: colors.success,
    backgroundColor: colors.card,
  },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  square: { width: 11, height: 11, borderRadius: 2, backgroundColor: colors.mapRoute },
  texts: { flex: 1, gap: 14 },
  textsCompact: { gap: 8 },
  label: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.mutedForeground },
  value: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  detail: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
}))
