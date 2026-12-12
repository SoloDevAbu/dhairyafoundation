import { router } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import { Text, View } from "react-native"

import { Card, PressableArea } from "@/components/ui"
import { inr, todayTrips, useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Today / recent totals and each completed trip's payout (mock). */
export default function EarningsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { trips } = useRider()
  const today = todayTrips(trips)
  const sum = (list: typeof trips) => list.reduce((s, t) => s + t.payout, 0)

  return (
    <RiderScreen>
      <Text style={styles.heading} accessibilityRole="header">
        Earnings
      </Text>

      <View style={styles.row}>
        <Card style={styles.stat}>
          <Text style={styles.small}>Today</Text>
          <Text style={styles.green}>{inr(sum(today))}</Text>
          <Text style={styles.muted}>
            {today.length} trip{today.length === 1 ? "" : "s"}
          </Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.small}>Recent Total</Text>
          <Text style={styles.value}>{inr(sum(trips))}</Text>
          <Text style={styles.muted}>
            {trips.length} trip{trips.length === 1 ? "" : "s"}
          </Text>
        </Card>
      </View>

      <Text style={styles.section}>Completed Trips</Text>
      <Card style={styles.list}>
        {trips.map((t, i) => (
          <PressableArea
            key={t.id}
            onPress={() =>
              router.push({
                pathname: "/ride-receipt/[id]",
                params: { id: t.id },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={`${t.from} to ${t.to}, ${inr(t.payout)}. Open receipt`}
            style={[styles.trip, i > 0 && styles.divider]}
          >
            <View style={styles.flex}>
              <Text style={styles.route}>
                {t.from} → {t.to}
              </Text>
              <Text style={styles.muted}>
                {t.when} · {t.km} km · #{t.id}
              </Text>
            </View>
            <Text style={styles.payout}>{inr(t.payout)}</Text>
            <ChevronRight size={16} color={colors.mutedForeground} />
          </PressableArea>
        ))}
      </Card>
      <Text style={styles.muted}>
        Payouts are settled to your bank account weekly by the NGO.
      </Text>
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 12 },
  heading: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  section: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
    marginTop: 4,
  },
  small: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
  },
  stat: { flex: 1, gap: 4 },
  green: { fontFamily: fonts.mono, fontSize: 22, color: colors.successText },
  value: { fontFamily: fonts.mono, fontSize: 22, color: colors.foreground },
  list: { gap: 0, paddingVertical: 4 },
  trip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  route: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  payout: { fontFamily: fonts.mono, fontSize: 15, color: colors.successText },
}))
