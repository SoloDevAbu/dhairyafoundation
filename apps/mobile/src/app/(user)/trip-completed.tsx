import { router, useLocalSearchParams } from "expo-router"
import { CircleCheck, Star } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { HelplineButton } from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card, Input, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import { formatIstTime } from "@/features/booking/schedule"
import type { Booking } from "@/features/booking/types"
import { formatKm } from "@/features/maps/geo"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import {
  confirmFare,
  getBookingExtras,
  submitFeedback,
} from "@/services/ambulance"

const RATING_LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"]

/**
 * Trip Completed (V2): drop-off summary, the agreed fare (driver ₹/km ×
 * distance, no base fare), what the passenger paid, and one driver rating.
 */
export default function TripCompletedScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { bookings, loading, error, refresh } = useBooking()
  const b = bookings.find((x) => x.id === id)
  const completed = b?.status === "completed"
  const extras = useLoad(completed ? id : null, () => getBookingExtras(id))

  if (!b || !completed) {
    return (
      <ScreenContainer header={<ScreenHeader title="Trip Completed" />}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={styles.small}>
              {error?.message ??
                (b ? "This trip is not completed yet." : "Trip not found.")}
            </Text>
            <Button label="Refresh" onPress={refresh} />
          </>
        )}
      </ScreenContainer>
    )
  }

  const confirmed = extras.data?.confirmedFarePaise ?? null
  const paid = b.paymentMethod === "online" ? b.paidOnline : confirmed !== null

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Trip Completed"
          subtitle={b.code}
          right={<HelplineButton compact />}
        />
      }
      footer={
        <>
          <Button
            label="Report a Problem"
            variant="ghost"
            onPress={() =>
              router.push({ pathname: "/complaint", params: { bookingId: b.id } })
            }
          />
          <Button
            label="Back to Home"
            variant="secondary"
            onPress={() => router.replace("/home")}
          />
        </>
      }
    >
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <CircleCheck size={26} color={colors.primaryForeground} />
        </View>
        <Text style={styles.heroTitle} accessibilityRole="header">
          Reached {b.destination.name}
        </Text>
        <Text style={styles.heroText}>
          Completed at {formatIstTime(b.updatedAt)} · {formatKm(b.distanceKm)}
        </Text>
      </View>

      <Card>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Fare</Text>
          {extras.data ? (
            <Badge
              tone={paid ? "success" : "primary"}
              label={paid ? "Paid" : "Payment due"}
            />
          ) : null}
        </View>
        <View style={styles.between}>
          <Text style={styles.lineLabel}>
            {formatKm(b.distanceKm)} × {ratePerKm(b.ratePaisePerKm)}
          </Text>
          <Text style={styles.total}>{inrFromPaise(b.farePaise)}</Text>
        </View>
        {confirmed !== null && confirmed !== b.farePaise ? (
          <Text style={styles.small}>
            You told us you paid {inrFromPaise(confirmed)}. The NGO will check
            the difference.
          </Text>
        ) : null}
      </Card>

      {extras.loading ? <ActivityIndicator color={colors.primary} /> : null}
      {extras.error && !extras.data ? (
        <Card>
          <Text style={styles.small}>{extras.error.message}</Text>
          <Button
            label="Try Again"
            variant="secondary"
            onPress={extras.reload}
          />
        </Card>
      ) : null}

      {extras.data && !paid ? (
        b.paymentMethod === "cash" ? (
          <ConfirmPaid booking={b} onDone={extras.reload} />
        ) : (
          <Card>
            <Text style={styles.cardTitle}>Online payment pending</Text>
            <Text style={styles.small}>
              We have not received your online payment yet. Please call the
              helpline to finish it.
            </Text>
            <HelplineButton />
          </Card>
        )
      ) : null}

      {extras.data ? (
        extras.data.rating !== null ? (
          <Card style={styles.center}>
            <Text style={styles.cardTitle}>Thanks for your feedback!</Text>
            <Text style={[styles.small, styles.textCenter]}>
              Your {extras.data.rating}-star rating helps us keep every ride
              safe.
            </Text>
          </Card>
        ) : (
          <RateDriver booking={b} onDone={extras.reload} />
        )
      ) : null}
    </ScreenContainer>
  )
}

/** Cash trips: the passenger says what they really paid. */
function ConfirmPaid({
  booking,
  onDone,
}: {
  booking: Booking
  onDone: () => Promise<void>
}) {
  const styles = useStyles()
  const [other, setOther] = useState(false)
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)

  const send = async (paise: number) => {
    setBusy(true)
    const result = await confirmFare(booking.id, paise)
    await onDone()
    setBusy(false)
    if (!result.ok) showAlert("Not saved", result.message)
  }
  const sendOther = () => {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount.trim())) {
      showAlert("Check the amount", "Enter the amount in rupees, like 1250.")
      return
    }
    void send(Math.round(Number(amount) * 100))
  }

  return (
    <Card>
      <Text style={styles.cardTitle}>Did you pay the driver?</Text>
      <Text style={styles.small}>
        Pay in cash, then tell us how much. If the driver asked for more than
        the agreed fare, enter what you really paid.
      </Text>
      {other ? (
        <>
          <Input
            label="Amount paid (₹)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            mono
          />
          <Button label="Save Amount" loading={busy} onPress={sendOther} />
        </>
      ) : (
        <>
          <Button
            label={`Yes, I Paid ${inrFromPaise(booking.farePaise)}`}
            loading={busy}
            onPress={() => send(booking.farePaise)}
          />
          <Button
            label="I Paid a Different Amount"
            variant="secondary"
            disabled={busy}
            onPress={() => setOther(true)}
          />
        </>
      )}
    </Card>
  )
}

function RateDriver({
  booking,
  onDone,
}: {
  booking: Booking
  onDone: () => Promise<void>
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState("")
  const [busy, setBusy] = useState(false)

  const send = async () => {
    setBusy(true)
    const result = await submitFeedback(booking.id, stars, comment)
    await onDone()
    setBusy(false)
    if (!result.ok) showAlert("Rating not sent", result.message)
  }

  return (
    <Card style={styles.center}>
      <View style={styles.center}>
        <Text style={styles.cardTitle}>Rate Your Driver</Text>
        <Text style={styles.small}>
          {booking.driver.name} · {booking.driver.vehicleNumber}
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
          value={comment}
          onChangeText={setComment}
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
          loading={busy}
          onPress={send}
          style={styles.stretch}
        />
      )}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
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
  lineLabel: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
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
