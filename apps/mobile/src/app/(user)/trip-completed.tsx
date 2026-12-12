import { router, useLocalSearchParams } from "expo-router"
import { CircleCheck, Star } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card, Input, PressableArea } from "@/components/ui"
import { useTrip } from "@/features/ambulance/trip-context"
import { formatPhone, useProfile } from "@/features/profile/profile-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Everything the screen needs, passed as route params by Live Trip Tracking. */
export type TripReceiptParams = {
  bookingId: string
  hospital: string
  droppedAt: string
  km: string
  mins: string
  baseLabel: string
  base: string
  perKm: string
  driver: string
  vehicle: string
  role: string
}

/** ₹1,250 (Indian digit grouping). */
const inr = (n: number) =>
  `₹${Math.round(n)
    .toString()
    .replace(/\B(?=(\d{2})+(\d)(?!\d))/g, ",")}`

const RATING_LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"]

/**
 * Trip Completed: drop-off summary, payment receipt and driver rating.
 * Opened by "Complete Trip & View Receipt". Mock payment (no gateway yet).
 */
export default function TripCompletedScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const p = useLocalSearchParams<TripReceiptParams>()
  const { profile } = useProfile()
  const { request } = useTrip()

  const km = Number(p.km) || 0
  const base = Number(p.base) || 0
  const distance = Math.round((Number(p.perKm) || 0) * km)
  const total = base + distance

  const bookAnother = () =>
    Alert.alert(
      "Book another ambulance?",
      "We will send your request to the nearest free driver now.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Book Now",
          onPress: () => {
            request()
            router.replace("/trip")
          },
        },
      ]
    )

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Trip Completed"
          right={
            p.bookingId ? (
              <Text style={styles.id}>#{p.bookingId}</Text>
            ) : undefined
          }
        />
      }
      footer={
        <View style={styles.row}>
          <Button
            label="Back to Home"
            variant="secondary"
            onPress={() => router.replace("/home")}
            style={styles.flex}
          />
          <Button
            label="Book Another"
            onPress={bookAnother}
            style={styles.flex}
          />
        </View>
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <CircleCheck size={26} color={colors.primaryForeground} />
        </View>
        <Text style={styles.heroTitle} accessibilityRole="header">
          Reached {p.hospital ?? "the hospital"}
        </Text>
        <Text style={styles.heroText}>
          Dropped off safely at {p.droppedAt} · {km.toFixed(1)} km in {p.mins}{" "}
          min{p.mins === "1" ? "" : "s"}
        </Text>
      </View>

      <Card>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Payment Receipt</Text>
          <Badge tone="success" label="Paid via UPI" />
        </View>
        <View style={styles.lines}>
          <View style={styles.between}>
            <Text style={styles.lineLabel}>{p.baseLabel}</Text>
            <Text style={styles.amount}>{inr(base)}</Text>
          </View>
          <View style={styles.between}>
            <Text style={styles.lineLabel}>
              Distance Charge ({km.toFixed(1)} km)
            </Text>
            <Text style={styles.amount}>{inr(distance)}</Text>
          </View>
        </View>
        <View style={[styles.between, styles.totalRow]}>
          <Text style={styles.cardTitle}>Total Paid</Text>
          <Text style={styles.total}>{inr(total)}</Text>
        </View>
        <Text style={styles.small}>
          Receipt sent to +91 {formatPhone(profile.phone)} via SMS.
        </Text>
      </Card>

      <Rating driver={p.driver} vehicle={p.vehicle} role={p.role} />
    </ScreenContainer>
  )
}

function Rating({
  driver,
  vehicle,
  role,
}: {
  driver?: string
  vehicle?: string
  role?: string
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [stars, setStars] = useState(0)
  const [feedback, setFeedback] = useState("")
  const [sent, setSent] = useState(false)

  if (sent) {
    return (
      <Card style={styles.center}>
        <Text style={styles.cardTitle}>Thanks for your feedback!</Text>
        <Text style={[styles.small, styles.textCenter]}>
          Your {stars}-star rating helps us keep every ride safe.
        </Text>
      </Card>
    )
  }

  return (
    <Card style={styles.center}>
      <View style={styles.center}>
        <Text style={styles.cardTitle}>Rate Your {role ?? "Driver"}</Text>
        <Text style={styles.small}>
          {driver} · {vehicle}
        </Text>
      </View>
      <View style={styles.stars} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <PressableArea
            key={n}
            onPress={() => setStars(n)}
            style={styles.star}
            accessibilityRole="radio"
            accessibilityState={{ checked: stars === n }}
            accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`}
          >
            <Star
              size={28}
              color={colors.warning}
              fill={n <= stars ? colors.warning : "transparent"}
            />
          </PressableArea>
        ))}
      </View>
      {stars > 0 && <Text style={styles.small}>{RATING_LABELS[stars]}</Text>}
      <View style={styles.stretch}>
        <Input
          value={feedback}
          onChangeText={setFeedback}
          placeholder="Optional feedback on response time or care…"
          multiline
          maxLength={500}
          style={styles.feedback}
        />
      </View>
      {stars > 0 && (
        <Button
          label="Submit Rating"
          variant="outline"
          onPress={() => setSent(true)}
          style={styles.stretch}
        />
      )}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  id: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  hero: {
    alignItems: "center",
    gap: 6,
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
    marginBottom: 4,
  },
  heroTitle: {
    fontFamily: fonts.title,
    fontSize: 22,
    textAlign: "center",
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
  totalRow: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  total: { fontFamily: fonts.mono, fontSize: 18, color: colors.primary },
  small: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  stars: { flexDirection: "row", gap: 4 },
  star: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  feedback: { minHeight: 72, textAlignVertical: "top" },
}))
