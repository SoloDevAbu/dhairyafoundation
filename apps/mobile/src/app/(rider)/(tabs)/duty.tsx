import { router } from "expo-router"
import { Power } from "lucide-react-native"
import { Text, View } from "react-native"

import { Button, Card } from "@/components/ui"
import { AMBULANCE_TYPE_LABELS } from "@/features/ambulance/ambulance-types"
import {
  inr,
  MOCK_RIDER,
  RIDER_RATE_CARDS,
  todayTrips,
  useRider,
} from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { ActiveRideCard, RideRequestCard } from "@/features/rider/ride-cards"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Driver home: rate card, today's earnings and trips, and the newest emergency ride. */
export default function DutyScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { onDuty, setOnDuty, requests, active, trips } = useRider()
  const rate = RIDER_RATE_CARDS[MOCK_RIDER.type]
  const today = todayTrips(trips)
  const earned = today.reduce((s, t) => s + t.payout, 0)
  const km = today.reduce((s, t) => s + t.km, 0)
  const next = requests[0]

  return (
    <RiderScreen>
      <View style={styles.rateCard}>
        <View style={styles.between}>
          <Text style={styles.overline}>YOUR ACTIVE RATE CARD</Text>
          <View style={styles.typeTag}>
            <Text style={styles.typeTagText}>
              {AMBULANCE_TYPE_LABELS[MOCK_RIDER.type]}
            </Text>
          </View>
        </View>
        <View style={styles.row}>
          <View style={styles.rateBox}>
            <Text style={styles.small}>Per Km Charge</Text>
            <Text style={styles.rateRed}>
              {inr(rate.perKm)}
              <Text style={styles.unit}>/km</Text>
            </Text>
          </View>
          <View style={styles.rateBox}>
            <Text style={styles.small}>Base Dispatch</Text>
            <Text style={styles.rate}>{inr(rate.base)}</Text>
          </View>
        </View>
        <Text style={styles.muted}>
          You earn{" "}
          <Text style={styles.bold}>
            {inr(rate.base)} base + {inr(rate.perKm)} per km
          </Text>{" "}
          for every km from pickup to hospital.
        </Text>
      </View>

      <View style={styles.row}>
        <Card style={styles.stat}>
          <Text style={styles.small}>Today&apos;s Earnings</Text>
          <Text style={styles.statGreen}>{inr(earned)}</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.small}>Completed Trips</Text>
          <Text style={styles.statValue}>
            {today.length} Trip{today.length === 1 ? "" : "s"} ·{" "}
            {Math.round(km)} km
          </Text>
        </Card>
      </View>

      {active ? (
        <ActiveRideCard />
      ) : !onDuty ? (
        <Card style={styles.center}>
          <Power size={28} color={colors.mutedForeground} />
          <Text style={styles.title}>You are off duty</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            Go on duty to start getting emergency rides near you.
          </Text>
          <Button
            label="Go On Duty"
            variant="success"
            onPress={() => setOnDuty(true)}
            style={styles.stretch}
          />
        </Card>
      ) : next ? (
        <RideRequestCard
          ride={next}
          onView={() => router.navigate("/requests")}
        />
      ) : (
        <Card style={styles.center}>
          <Text style={styles.title}>Waiting for rides</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            Stay on duty. New emergency rides near you appear here.
          </Text>
        </Card>
      )}
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", gap: 12 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  bold: { fontFamily: fonts.bodySemi, color: colors.foreground },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 17,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
  },
  small: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  rateCard: {
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.card,
  },
  overline: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    letterSpacing: 0.4,
    color: colors.primary,
  },
  typeTag: {
    backgroundColor: colors.secondary,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  typeTagText: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    color: colors.primary,
  },
  rateBox: {
    flex: 1,
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
  },
  rateRed: { fontFamily: fonts.mono, fontSize: 24, color: colors.primary },
  rate: { fontFamily: fonts.mono, fontSize: 24, color: colors.foreground },
  unit: { fontFamily: fonts.mono, fontSize: 12, color: colors.primary },
  stat: { flex: 1, gap: 4 },
  statGreen: {
    fontFamily: fonts.mono,
    fontSize: 20,
    color: colors.successText,
  },
  statValue: { fontFamily: fonts.mono, fontSize: 18, color: colors.foreground },
}))
