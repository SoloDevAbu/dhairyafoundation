import { router } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import { ActivityIndicator, Text, View } from "react-native"

import { Button, Card, PressableArea } from "@/components/ui"
import { inrFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import { formatKm } from "@/features/maps/geo"
import { sumFares, todayTrips, useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Today's fares, NGO commission due and each completed trip. */
export default function EarningsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { trips, eligibility, loading } = useRider()
  const today = todayTrips(trips)

  return (
    <RiderScreen>
      <Text style={styles.heading} accessibilityRole="header">
        Earnings
      </Text>

      <View style={styles.row}>
        <Card style={styles.stat}>
          <Text style={styles.small}>Today</Text>
          <Text style={styles.green}>{inrFromPaise(sumFares(today))}</Text>
          <Text style={styles.muted}>
            {today.length} trip{today.length === 1 ? "" : "s"}
          </Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.small}>NGO commission due</Text>
          <Text style={styles.value}>{eligibility ? inrFromPaise(eligibility.duesPaise) : "—"}</Text>
          <Text style={styles.muted}>
            {eligibility
              ? `${eligibility.unpaidCashRides} of ${eligibility.maxUnpaidCashRides} unpaid cash trips`
              : " "}
          </Text>
        </Card>
      </View>

      {eligibility ? (
        <Card>
          <Text style={styles.muted}>
            {eligibility.duesBlocked
              ? "New requests are paused until your dues are paid."
              : eligibility.duesPaise > 0
                ? "Pay the NGO its commission on your cash trips."
                : "You have no commission due."}
          </Text>
          <Button
            label={
              eligibility.duesPaise > 0 ? "Pay Commission" : "Commission Payments"
            }
            variant={eligibility.duesPaise > 0 ? "primary" : "secondary"}
            onPress={() => router.push("/pay-commission")}
          />
        </Card>
      ) : null}

      <Text style={styles.section}>Completed Trips</Text>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {!loading && trips.length === 0 ? (
        <Card>
          <Text style={styles.muted}>
            No completed trips yet. Each finished trip is listed here.
          </Text>
        </Card>
      ) : null}
      {trips.length > 0 ? (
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
            accessibilityLabel={`${t.pickup.name} to ${t.destination.name}, ${inrFromPaise(t.farePaise)}. Open receipt`}
            style={[styles.trip, i > 0 && styles.divider]}
          >
            <View style={styles.flex}>
              <Text style={styles.route}>
                {t.pickup.name} → {t.destination.name}
              </Text>
              <Text style={styles.muted}>
                {relativeIstDate(t.updatedAt)}, {formatIstTime(t.updatedAt)} ·{" "}
                {formatKm(t.distanceKm)} · {t.code}
              </Text>
            </View>
            <Text style={styles.payout}>{inrFromPaise(t.farePaise)}</Text>
            <ChevronRight size={16} color={colors.mutedForeground} />
          </PressableArea>
        ))}
      </Card>
      ) : null}
      <Text style={styles.muted}>
        You collect cash fares yourself and owe the NGO its commission. New
        requests pause when unpaid cash trips reach the limit.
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
