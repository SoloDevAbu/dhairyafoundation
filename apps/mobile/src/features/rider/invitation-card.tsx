import { router } from "expo-router"
import { Clock, Hourglass, MapPin, Navigation } from "lucide-react-native"
import { Alert, Text, View } from "react-native"

import { Badge, Button } from "@/components/ui"
import { estimateFarePaise, inrFromPaise, ratePerKm } from "@/features/booking/fare"
import { countdown, useNow } from "@/features/booking/use-now"
import { formatKm } from "@/features/maps/geo"
import { type Invitation, useRider } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const CLOSED_LABEL: Partial<Record<Invitation["status"], { text: string; tone: "success" | "neutral" | "destructive" }>> = {
  selected: { text: "Booked by user", tone: "success" },
  not_selected: { text: "User chose another driver", tone: "neutral" },
  expired: { text: "Request closed", tone: "neutral" },
  rejected: { text: "You declined", tone: "neutral" },
  withdrawn: { text: "You withdrew", tone: "neutral" },
}

/**
 * One request in the driver inbox: coarse pickup area, destination, distance,
 * your ₹/km and estimate, deadline. Accept freezes the quote; it does not
 * reserve time. The user may choose another driver.
 */
export function InvitationCard({ invitation: inv }: { invitation: Invitation }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const now = useNow()
  const { ratePaisePerKm, accept, reject, withdraw, requestsEnabled } = useRider()
  const rate = inv.acceptedRatePaise ?? ratePaisePerKm
  const estimate = estimateFarePaise(inv.distanceKm, rate)
  const closed = CLOSED_LABEL[inv.status]

  const confirmAccept = () =>
    Alert.alert(
      "Accept this request?",
      `You quote ${ratePerKm(rate)} · about ${inrFromPaise(estimate)}. The user compares drivers and picks a time from your calendar. Nothing is booked yet.`,
      [
        { text: "Back", style: "cancel" },
        { text: "Accept", onPress: () => accept(inv.id) },
      ]
    )
  const confirmReject = () =>
    Alert.alert("Decline this request?", "It will leave your inbox.", [
      { text: "Back", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: () => reject(inv.id) },
    ])
  const confirmWithdraw = () =>
    Alert.alert("Withdraw your interest?", "The user will no longer see your card.", [
      { text: "Keep", style: "cancel" },
      { text: "Withdraw", style: "destructive", onPress: () => withdraw(inv.id) },
    ])

  return (
    <View style={[styles.card, inv.status === "pending" && styles.cardNew]}>
      <View style={styles.head}>
        {inv.status === "pending" ? (
          <Badge label="New request" />
        ) : inv.status === "accepted" ? (
          <Badge label="Awaiting user selection" tone="success" />
        ) : closed ? (
          <Badge label={closed.text} tone={closed.tone} />
        ) : null}
        {inv.status === "pending" || inv.status === "accepted" ? (
          <View style={styles.timer}>
            <Clock size={13} color={colors.primary} />
            <Text style={styles.timerText}>{countdown(inv.expiresAt, now)}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.route}>
        <View style={styles.routeRow}>
          <MapPin size={16} color={colors.success} />
          <Text style={styles.area} numberOfLines={1}>
            {inv.pickupArea}
          </Text>
        </View>
        <View style={styles.routeRow}>
          <Navigation size={16} color={colors.foreground} />
          <Text style={styles.area} numberOfLines={1}>
            To {inv.destinationArea}
          </Text>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat label="Distance" value={formatKm(inv.distanceKm)} />
        <Stat label={inv.acceptedRatePaise ? "Your quote" : "Your rate"} value={ratePerKm(rate)} />
        <Stat label="Estimate" value={inrFromPaise(estimate)} strong />
      </View>

      {inv.status === "pending" ? (
        <View style={styles.actions}>
          <Button label="Decline" variant="secondary" onPress={confirmReject} style={styles.flex} />
          <Button
            label="Accept"
            variant="success"
            onPress={confirmAccept}
            disabled={!requestsEnabled}
            style={styles.flex}
          />
        </View>
      ) : inv.status === "accepted" ? (
        <View style={styles.waitRow}>
          <Hourglass size={16} color={colors.mutedForeground} />
          <Text style={[styles.muted, styles.flex]}>
            The user is comparing drivers. No time is blocked until they confirm.
          </Text>
          <Button label="Withdraw" variant="ghost" onPress={confirmWithdraw} />
        </View>
      ) : inv.status === "selected" && inv.journeyId ? (
        <Button
          label="Open Journey"
          onPress={() =>
            router.push({ pathname: "/journey/[id]", params: { id: inv.journeyId! } })
          }
        />
      ) : null}
    </View>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, strong && styles.statStrong]}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  card: {
    gap: 14,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  cardNew: { borderColor: colors.primary },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  timerText: { fontFamily: fonts.mono, fontSize: 12, color: colors.primary },
  route: { gap: 8 },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  area: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  stats: {
    flexDirection: "row",
    borderRadius: radius.md,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stat: { flex: 1, paddingVertical: 10, alignItems: "center", gap: 2 },
  statLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.mutedForeground },
  statValue: { fontFamily: fonts.mono, fontSize: 14, color: colors.foreground },
  statStrong: { fontFamily: fonts.title, fontSize: 17, color: colors.successText },
  actions: { flexDirection: "row", gap: 8 },
  waitRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  muted: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
}))
