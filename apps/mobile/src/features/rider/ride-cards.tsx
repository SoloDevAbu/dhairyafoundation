import { router } from "expo-router"
import { Navigation, Phone } from "lucide-react-native"
import { Alert, Linking, Text, View } from "react-native"

import { Button } from "@/components/ui"
import {
  inr,
  MOCK_RIDER,
  payoutFor,
  RIDER_RATE_CARDS,
  type RideRequest,
  useRider,
} from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** "Est. Driver Payout: ₹583 (₹450 + 3.8 km × ₹35)" */
export function PayoutLine({ ride }: { ride: RideRequest }) {
  const styles = useStyles()
  const r = RIDER_RATE_CARDS[MOCK_RIDER.type]
  return (
    <Text style={styles.muted}>
      Est. Driver Payout:{" "}
      <Text style={styles.bold}>
        {inr(payoutFor(ride.tripKm, MOCK_RIDER.type))}
      </Text>{" "}
      ({inr(r.base)} + {ride.tripKm} km × {inr(r.perKm)})
    </Text>
  )
}

/** Red "new emergency ride" card. `full` adds pickup details and Accept / Decline. */
export function RideRequestCard({
  ride,
  full,
  onView,
}: {
  ride: RideRequest
  full?: boolean
  onView?: () => void
}) {
  const styles = useStyles()
  const { accept, decline, active } = useRider()

  const onAccept = () => {
    if (active) {
      Alert.alert(
        "You already have a ride",
        "Finish it before accepting another."
      )
      return
    }
    accept(ride.id)
  }

  const onDecline = () =>
    Alert.alert("Decline this ride?", "It goes to the next nearest driver.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Decline",
        style: "destructive",
        onPress: () => decline(ride.id),
      },
    ])

  return (
    <View style={styles.request}>
      <View style={styles.between}>
        <View style={styles.newTag}>
          <Text style={styles.newTagText}>NEW EMERGENCY RIDE</Text>
        </View>
        <Text style={styles.monoRed}>{ride.tripKm} km trip</Text>
      </View>
      <Text style={styles.route} accessibilityRole="header">
        {ride.from} → {ride.to}
      </Text>
      <PayoutLine ride={ride} />

      {full && (
        <View style={styles.details}>
          <Text style={styles.detail}>
            Pickup: {ride.from}, {ride.fromDetail}
          </Text>
          <Text style={styles.detail}>
            {ride.pickupKm} km from you · {ride.note}
          </Text>
        </View>
      )}

      {full ? (
        <View style={styles.row}>
          <Button
            label="Decline"
            variant="secondary"
            onPress={onDecline}
            style={styles.flex}
          />
          <Button
            label="Accept Ride"
            variant="success"
            onPress={onAccept}
            style={styles.flex}
          />
        </View>
      ) : (
        <Button label="View Request & Payout" onPress={onView ?? (() => {})} />
      )}
    </View>
  )
}

/** Accepted ride: navigate, call the patient, complete. */
export function ActiveRideCard() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { active, completeActive } = useRider()
  if (!active) return null

  const navigate = () =>
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${active.pickupLat},${active.pickupLng}&travelmode=driving`
    )

  const complete = () =>
    Alert.alert(
      "Complete this ride?",
      `Patient dropped at ${active.to}. You earn ${inr(payoutFor(active.tripKm, MOCK_RIDER.type))}.`,
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Complete",
          onPress: () => {
            const trip = completeActive()
            if (trip) {
              router.push({
                pathname: "/ride-receipt/[id]",
                params: { id: trip.id },
              })
            }
          },
        },
      ]
    )

  return (
    <View style={styles.activeCard}>
      <View style={styles.between}>
        <View style={styles.activeTag}>
          <Text style={styles.activeTagText}>ACTIVE RIDE</Text>
        </View>
        <Text style={styles.monoMuted}>#{active.id}</Text>
      </View>
      <Text style={styles.route}>
        {active.from} → {active.to}
      </Text>
      <Text style={styles.muted}>
        Pickup: {active.fromDetail} · {active.pickupKm} km away
      </Text>
      <PayoutLine ride={active} />
      <View style={styles.row}>
        <Button
          label="Navigate"
          icon={<Navigation size={18} color={colors.primaryForeground} />}
          onPress={navigate}
          style={styles.flex}
        />
        <Button
          label="Call Patient"
          variant="secondary"
          icon={<Phone size={18} color={colors.foreground} />}
          onPress={() => Linking.openURL(`tel:${active.patientPhone}`)}
          style={styles.flex}
        />
      </View>
      <Button label="Complete Ride" variant="success" onPress={complete} />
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
    gap: 8,
  },
  bold: { fontFamily: fonts.bodySemi, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  request: {
    gap: 10,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.secondary,
  },
  newTag: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  newTagText: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    color: colors.primaryForeground,
  },
  monoRed: { fontFamily: fonts.mono, fontSize: 12, color: colors.primary },
  monoMuted: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  route: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  details: {
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detail: { fontFamily: fonts.body, fontSize: 13, color: colors.foreground },
  activeCard: {
    gap: 10,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSoft,
  },
  activeTag: {
    backgroundColor: colors.successSolid,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  activeTagText: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    color: colors.primaryForeground,
  },
}))
