import { router, useLocalSearchParams } from "expo-router"
import { Banknote, CalendarClock, Smartphone } from "lucide-react-native"
import { useRef, useState } from "react"
import { Alert, Text, View } from "react-native"

import {
  DriverAvatar,
  HelplineButton,
  Rating,
  RouteSummary,
} from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, Card, PressableArea } from "@/components/ui"
import {
  BOOKING_ERROR_TEXT,
  useBooking,
} from "@/features/booking/booking-context"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import {
  formatIstDate,
  formatIstTime,
  plannedDurationMin,
  SCHEDULE,
} from "@/features/booking/schedule"
import type { PaymentMethod } from "@/features/booking/types"
import { formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const PAYMENT_OPTIONS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "cash", label: "Cash to driver", hint: "Pay after the trip" },
  { value: "online", label: "Online (UPI / Card)", hint: "Pay in the app after the trip" },
]

/** Final check before booking: ambulance, time, route, price, payment. One Confirm. */
export default function ReviewScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { requestId, responseId, start } = useLocalSearchParams<{
    requestId: string
    responseId: string
    start: string
  }>()
  const { requests, confirmBooking } = useBooking()
  const [payment, setPayment] = useState<PaymentMethod>("cash")
  const [busy, setBusy] = useState(false)
  const submitted = useRef(false)

  const request = requests.find((r) => r.id === requestId)
  const response = request?.responses.find((r) => r.responseId === responseId)
  const startMs = Number(start)

  if (!request || !response || !Number.isFinite(startMs)) {
    return (
      <ScreenContainer header={<ScreenHeader title="Review" />}>
        <Text style={styles.muted}>This choice is no longer available.</Text>
      </ScreenContainer>
    )
  }
  const d = response.driver
  const endMs =
    startMs + (plannedDurationMin(request.distanceKm) + SCHEDULE.turnaroundMin) * 60_000

  const confirm = () => {
    // One tap = one booking, even on a double tap.
    if (submitted.current) return
    submitted.current = true
    setBusy(true)
    setTimeout(() => {
      const res = confirmBooking(
        request.id,
        response.responseId,
        { start: startMs, end: endMs },
        payment
      )
      setBusy(false)
      if (!res.ok) {
        submitted.current = false
        Alert.alert("Could not confirm", BOOKING_ERROR_TEXT[res.error], [
          {
            text: res.error === "SLOT_UNAVAILABLE" ? "Choose Another Time" : "OK",
            onPress: () => router.back(),
          },
        ])
        return
      }
      router.dismissAll()
      router.push({ pathname: "/booking/[id]", params: { id: res.value, fresh: "1" } })
    }, 700)
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Review booking"
          subtitle="Nothing is booked until you confirm"
          right={<HelplineButton compact />}
        />
      }
      footer={
        <Button
          label={`Confirm Booking · ${inrFromPaise(response.estimatedFarePaise)}`}
          loading={busy}
          onPress={confirm}
        />
      }
    >
      <View style={styles.mapBox}>
        <RouteMap
          preview
          pickup={request.pickup.coords}
          drop={request.destination.coords}
          route={request.route}
          padding={{ top: 36, right: 36, bottom: 36, left: 36 }}
        />
      </View>

      <Card>
        <View style={styles.when}>
          <CalendarClock size={20} color={colors.primary} />
          <View style={styles.flex}>
            <Text style={styles.whenDate}>{formatIstDate(startMs)}</Text>
            <Text style={styles.muted}>
              Pickup at {formatIstTime(startMs)} · driver blocks time till{" "}
              {formatIstTime(endMs)}
            </Text>
          </View>
        </View>
        <RouteSummary
          pickup={request.pickup.name}
          pickupDetail={request.pickup.detail}
          drop={request.destination.name}
          dropDetail={request.destination.detail}
        />
      </Card>

      <Card>
        <View style={styles.driver}>
          <DriverAvatar initials={d.initials} verified={d.verified} size={48} />
          <View style={styles.flex}>
            <Text style={styles.name}>{d.name}</Text>
            <Text style={styles.muted}>
              {CATEGORY_LABELS[d.category]} · {d.vehicleModel}
            </Text>
          </View>
          <Rating average={d.averageRating} count={d.reviewCount} />
        </View>
        <View style={styles.divider} />
        <Line label="Rate" value={ratePerKm(response.ratePaisePerKm)} />
        <Line label="Distance" value={formatKm(request.distanceKm)} />
        <Line label="Estimated total" value={inrFromPaise(response.estimatedFarePaise)} strong />
      </Card>

      <View style={styles.payments} accessibilityRole="radiogroup">
        <Text style={styles.section}>Payment</Text>
        {PAYMENT_OPTIONS.map((o) => {
          const active = o.value === payment
          const Icon = o.value === "cash" ? Banknote : Smartphone
          return (
            <PressableArea
              key={o.value}
              onPress={() => setPayment(o.value)}
              style={[styles.payment, active && styles.paymentActive]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Icon size={20} color={active ? colors.primary : colors.mutedForeground} />
              <View style={styles.flex}>
                <Text style={styles.payLabel}>{o.label}</Text>
                <Text style={styles.muted}>{o.hint}</Text>
              </View>
              <View style={[styles.radio, active && styles.radioActive]}>
                {active ? <View style={styles.radioDot} /> : null}
              </View>
            </PressableArea>
          )
        })}
      </View>

      <Text style={styles.footnote}>
        By confirming, {d.name} is booked for this time. Other drivers are told
        the request closed. You can change the time or cancel from My Trips.
      </Text>
    </ScreenContainer>
  )
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.lineStrong]}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  mapBox: {
    height: 180,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  when: { flexDirection: "row", gap: 12, alignItems: "center" },
  whenDate: { fontFamily: fonts.title, fontSize: 18, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.mutedForeground },
  driver: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  divider: { height: 1, backgroundColor: colors.border },
  line: { flexDirection: "row", justifyContent: "space-between" },
  lineLabel: { fontFamily: fonts.body, fontSize: 14, color: colors.mutedForeground },
  lineValue: { fontFamily: fonts.mono, fontSize: 14, color: colors.foreground },
  lineStrong: { fontFamily: fonts.title, fontSize: 20 },
  section: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  payments: { gap: 8 },
  payment: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  paymentActive: { borderColor: colors.primary, backgroundColor: colors.blush },
  payLabel: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  footnote: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
}))
