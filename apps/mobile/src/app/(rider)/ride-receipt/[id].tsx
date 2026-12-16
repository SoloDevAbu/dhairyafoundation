import { router, useLocalSearchParams } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { CircleCheck, Landmark } from "lucide-react-native"
import { Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { AMBULANCE_TYPE_LABELS } from "@/features/ambulance/ambulance-types"
import {
  inr,
  MOCK_RIDER,
  RIDER_RATE_CARDS,
  todayTrips,
  useRider,
} from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Driver Ride Receipt: opens after "Complete Ride". Shows what the driver earned
 * (base + km × per km), trip details and today's total. Mock data.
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
        label="Back to Duty"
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

  const rate = RIDER_RATE_CARDS[MOCK_RIDER.type]
  const distance = trip.payout - rate.base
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
        <Text style={styles.heroLabel}>You earned</Text>
        <Text style={styles.heroAmount} accessibilityRole="header">
          {inr(trip.payout)}
        </Text>
        <Text style={styles.heroText}>
          {trip.from} → {trip.to} · {trip.km} km · {time}
        </Text>
      </View>

      <Card>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Payout Breakdown</Text>
          <Badge tone="success" label="Added to Earnings" />
        </View>
        <View style={styles.lines}>
          <Line
            label={`Base Dispatch (${AMBULANCE_TYPE_LABELS[MOCK_RIDER.type]})`}
            value={inr(rate.base)}
          />
          <Line
            label={`Distance ${trip.km} km × ${inr(rate.perKm)}`}
            value={inr(distance)}
          />
        </View>
        <View style={[styles.between, styles.totalRow]}>
          <Text style={styles.cardTitle}>Total Earned</Text>
          <Text style={styles.total}>{inr(trip.payout)}</Text>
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
          Dhairya Foundation settles your payout to your bank account every
          week.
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
