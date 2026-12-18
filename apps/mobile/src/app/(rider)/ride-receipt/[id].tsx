import { router, useLocalSearchParams } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { CircleCheck, Landmark } from "lucide-react-native"
import { Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { inr, todayTrips, useRider } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Driver Ride Receipt: opens after "Complete Trip". Shows the fare
 * (km × your ₹/km, no base fare), the NGO commission due, trip details and
 * today's total. Mock data.
 */
export default function RideReceiptScreen() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { trips } = useRider()
  const trip = trips.find((t) => t.id === id)
  const footer = (
    <View style={styles.row}>
      <Button
        label="View Earnings"
        variant="secondary"
        onPress={() => router.replace("/earnings")}
        style={styles.flex}
      />
      <Button
        label="Back to Today"
        onPress={() => router.replace("/duty")}
        style={styles.flex}
      />
    </View>
  )

  if (!trip) {
    return (
      <ScreenContainer
        header={<ScreenHeader title="Ride Receipt" />}
        footer={footer}
      >
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <Card>
          <Text style={styles.title}>Receipt not found</Text>
          <Text style={styles.muted}>
            Your completed rides are listed in Earnings.
          </Text>
        </Card>
      </ScreenContainer>
    )
  }

  const perKm = trip.km > 0 ? trip.payout / trip.km : 0
  const today = todayTrips(trips)
  const todayTotal = today.reduce((s, t) => s + t.payout, 0)
  const time = trip.when.replace(/^Today, /, "")

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Ride Completed"
          right={<Text style={styles.id}>#{trip.id}</Text>}
        />
      }
      footer={footer}
    >
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <CircleCheck size={26} color={colors.primaryForeground} />
        </View>
        <Text style={styles.heroLabel}>Trip fare</Text>
        <Text style={styles.heroAmount} accessibilityRole="header">
          {inr(trip.payout)}
        </Text>
        <Text style={styles.heroText}>
          {trip.from} → {trip.to} · {trip.km} km · {time}
        </Text>
      </View>

      <Card>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Fare Breakdown</Text>
          <Badge tone="success" label="Added to Earnings" />
        </View>
        <View style={styles.lines}>
          <Line
            label={`Distance ${trip.km} km × ${inr(perKm)}/km`}
            value={inr(trip.payout)}
          />
          <Line label="NGO commission due (10%)" value={`− ${inr(trip.commission)}`} />
        </View>
        <View style={[styles.between, styles.totalRow]}>
          <Text style={styles.cardTitle}>You keep</Text>
          <Text style={styles.total}>{inr(trip.payout - trip.commission)}</Text>
        </View>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Ride Details</Text>
        <View style={styles.lines}>
          <Line label="Booking ID" value={`#${trip.id}`} />
          <Line
            label="Pickup"
            value={
              trip.fromDetail ? `${trip.from}, ${trip.fromDetail}` : trip.from
            }
            plain
          />
          <Line label="Drop" value={trip.to} plain />
          <Line label="Distance" value={`${trip.km} km`} />
          <Line label="Completed" value={trip.when} plain />
        </View>
      </Card>

      <Card style={styles.todayCard}>
        <View style={styles.flex}>
          <Text style={styles.small}>Today&apos;s Earnings</Text>
          <Text style={styles.today}>{inr(todayTotal)}</Text>
        </View>
        <Text style={styles.muted}>
          {today.length} trip{today.length === 1 ? "" : "s"}
        </Text>
      </Card>

      <View style={styles.note}>
        <Landmark size={16} color={colors.mutedForeground} />
        <Text style={[styles.muted, styles.flex]}>
          Pay commission dues from Earnings. New requests pause when dues pass
          the NGO limit.
        </Text>
      </View>
    </ScreenContainer>
  )
}

function Line({
  label,
  value,
  plain,
}: {
  label: string
  value: string
  plain?: boolean
}) {
  const styles = useStyles()
  return (
    <View style={styles.between}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={plain ? styles.plainValue : styles.amount}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  id: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  hero: {
    alignItems: "center",
    gap: 4,
    padding: 20,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSoft,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  heroLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.successText,
  },
  heroAmount: {
    fontFamily: fonts.mono,
    fontSize: 36,
    color: colors.successText,
  },
  heroText: {
    fontFamily: fonts.body,
    fontSize: 14,
    textAlign: "center",
    color: colors.successText,
  },
  cardTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  lines: { gap: 10 },
  lineLabel: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  amount: { fontFamily: fonts.mono, fontSize: 14, color: colors.foreground },
  plainValue: {
    flexShrink: 1,
    textAlign: "right",
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
  },
  totalRow: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  total: { fontFamily: fonts.mono, fontSize: 20, color: colors.successText },
  todayCard: { flexDirection: "row", alignItems: "center" },
  small: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  today: { fontFamily: fonts.mono, fontSize: 20, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  note: { flexDirection: "row", alignItems: "center", gap: 8 },
}))
