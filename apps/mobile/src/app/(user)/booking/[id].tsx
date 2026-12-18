import { router, useLocalSearchParams } from "expo-router"
import {
  BellRing,
  CalendarClock,
  CircleCheck,
  FlaskConical,
  Navigation,
  Phone,
} from "lucide-react-native"
import { useState } from "react"
import { Alert, Linking, Modal, Text, View } from "react-native"

import {
  DriverAvatar,
  HelplineButton,
  RouteSummary,
  StatusTimeline,
  type TimelineStep,
} from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import {
  BOOKING_STATUS_LABELS,
  CATEGORY_LABELS,
} from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import {
  formatIstDate,
  formatIstTime,
  relativeIstDate,
} from "@/features/booking/schedule"
import type { Booking, BookingStatus } from "@/features/booking/types"
import { formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const CANCEL_REASONS = [
  "Patient no longer needs transport",
  "Found another ambulance",
  "Wrong time or place",
  "Hospital asked to wait",
  "Other reason",
]

const ORDER: BookingStatus[] = [
  "confirmed",
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
  "completed",
]

function timeline(b: Booking): TimelineStep[] {
  const at = ORDER.indexOf(b.status)
  const labels = [
    `Confirmed · ${relativeIstDate(b.scheduledStart)} ${formatIstTime(b.scheduledStart)}`,
    "Driver on the way",
    "Driver arrived at pickup",
    `On the way to ${b.destination.name}`,
    "Trip completed",
  ]
  return labels.map((label, i) => ({
    label,
    state:
      b.status === "completed" || i < at ? "done" : i === at ? "now" : "next",
  }))
}

const TONE = {
  confirmed: "primary",
  driver_en_route: "success",
  arrived_at_pickup: "success",
  in_progress: "success",
  completed: "neutral",
  cancelled: "destructive",
  no_show: "destructive",
} as const

/** Confirmed booking: code, time, driver, route, fare and the next action. */
export default function BookingScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>()
  const { bookings, cancelBooking, simulateDeparture } = useBooking()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState<string | null>(null)

  const b = bookings.find((x) => x.id === id)
  if (!b) {
    return (
      <ScreenContainer header={<ScreenHeader title="Booking" />}>
        <Text style={styles.muted}>Booking not found.</Text>
      </ScreenContainer>
    )
  }

  const live =
    b.status === "driver_en_route" ||
    b.status === "arrived_at_pickup" ||
    b.status === "in_progress"
  const ended = b.status === "cancelled" || b.status === "no_show"

  const callDriver = () =>
    Linking.openURL(`tel:${b.driver.phone}`).catch(() =>
      Alert.alert("Unable to place call", `Please dial ${b.driver.phone}.`)
    )

  const footer =
    b.status === "confirmed" ? (
      <View style={styles.row}>
        <Button
          label="Change Time"
          variant="secondary"
          style={styles.flex}
          onPress={() =>
            router.push({
              pathname: "/request/schedule/[responseId]",
              params: { responseId: b.responseId, bookingId: b.id },
            })
          }
        />
        <Button
          label="Cancel"
          variant="outline"
          style={styles.flex}
          onPress={() => setCancelOpen(true)}
        />
      </View>
    ) : live ? (
      <Button
        label="Track Live"
        icon={<Navigation size={18} color={colors.primaryForeground} />}
        onPress={() =>
          router.push({ pathname: "/booking/track/[id]", params: { id: b.id } })
        }
      />
    ) : b.status === "completed" && (!b.paid || !b.rated) ? (
      <Button
        label={b.paid ? "Rate Your Driver" : `Pay ${inrFromPaise(b.agreedFarePaise)} & Rate`}
        onPress={() =>
          router.push({ pathname: "/trip-completed", params: { id: b.id } })
        }
      />
    ) : (
      <Button label="Book an Ambulance" onPress={() => router.replace("/home")} />
    )

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={b.code}
          subtitle={BOOKING_STATUS_LABELS[b.status]}
          onBack={() => (router.canGoBack() ? router.back() : router.replace("/trip"))}
          right={<HelplineButton compact />}
        />
      }
      footer={footer}
    >
      {fresh && b.status === "confirmed" ? (
        <View style={styles.success}>
          <CircleCheck size={24} color={colors.successText} />
          <View style={styles.flex}>
            <Text style={styles.successTitle}>Booking confirmed</Text>
            <Text style={styles.successText}>
              {b.driver.name} will pick you up {relativeIstDate(b.scheduledStart).toLowerCase()} at{" "}
              {formatIstTime(b.scheduledStart)}.
            </Text>
          </View>
        </View>
      ) : null}

      <Card>
        <View style={styles.between}>
          <View style={styles.when}>
            <CalendarClock size={20} color={colors.primary} />
            <View>
              <Text style={styles.whenDate}>{formatIstDate(b.scheduledStart)}</Text>
              <Text style={styles.muted}>Pickup at {formatIstTime(b.scheduledStart)}</Text>
            </View>
          </View>
          <Badge label={BOOKING_STATUS_LABELS[b.status]} tone={TONE[b.status]} />
        </View>
        <View style={styles.mapBox}>
          <RouteMap
            preview
            pickup={b.pickup.coords}
            drop={b.destination.coords}
            route={b.route}
            padding={{ top: 30, right: 30, bottom: 30, left: 30 }}
          />
        </View>
        <RouteSummary
          pickup={b.pickup.name}
          pickupDetail={b.pickup.detail}
          drop={b.destination.name}
          dropDetail={b.destination.detail}
        />
      </Card>

      <Card>
        <View style={styles.driver}>
          <DriverAvatar initials={b.driver.initials} verified={b.driver.verified} size={52} />
          <View style={styles.flex}>
            <Text style={styles.name}>{b.driver.name}</Text>
            <Text style={styles.muted}>
              {CATEGORY_LABELS[b.driver.category]} · {b.driver.vehicleModel}
            </Text>
            <View style={styles.plate}>
              <Text style={styles.plateText}>{b.driver.vehicleNumber}</Text>
            </View>
          </View>
          {!ended && b.status !== "completed" ? (
            <PressableArea
              onPress={callDriver}
              style={styles.call}
              accessibilityRole="button"
              accessibilityLabel={`Call ${b.driver.name}`}
            >
              <Phone size={20} color={colors.primaryForeground} />
            </PressableArea>
          ) : null}
        </View>
      </Card>

      {ended ? (
        <Card>
          <Text style={styles.section}>Cancelled</Text>
          <Text style={styles.muted}>{b.cancelReason}</Text>
          <Text style={styles.muted}>The driver&apos;s time was released. No fee is charged.</Text>
        </Card>
      ) : (
        <Card>
          <Text style={styles.section}>Status</Text>
          <StatusTimeline steps={timeline(b)} />
          {b.status === "confirmed" ? (
            <View style={styles.reminder}>
              <BellRing size={16} color={colors.mutedForeground} />
              <Text style={[styles.muted, styles.flex]}>
                We will remind you 24 hours and 1 hour before pickup. Live
                tracking starts when the driver leaves.
              </Text>
            </View>
          ) : null}
        </Card>
      )}

      <Card>
        <Text style={styles.section}>Fare</Text>
        <Line label="Rate" value={ratePerKm(b.ratePaisePerKm)} />
        <Line label="Distance" value={formatKm(b.distanceKm)} />
        <Line label="Agreed fare" value={inrFromPaise(b.agreedFarePaise)} strong />
        <Line
          label="Payment"
          value={`${b.paymentMethod === "cash" ? "Cash" : "Online"} · ${b.paid ? "Paid" : "after trip"}`}
        />
      </Card>

      {b.status === "confirmed" ? (
        <View style={styles.dev}>
          <View style={styles.devHead}>
            <FlaskConical size={16} color={colors.mutedForeground} />
            <Text style={styles.devTitle}>Demo only</Text>
          </View>
          <Text style={styles.muted}>
            Pretend it is pickup time: the driver leaves now and live tracking starts.
          </Text>
          <Button
            label="Driver Leaves Now"
            variant="secondary"
            onPress={() => {
              simulateDeparture(b.id)
              router.push({ pathname: "/booking/track/[id]", params: { id: b.id } })
            }}
          />
        </View>
      ) : null}

      <Modal
        visible={cancelOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.section}>Why are you cancelling?</Text>
            <Text style={styles.muted}>
              {b.driver.name} will be told. The time is released and no fee applies.
            </Text>
            <View style={styles.reasons} accessibilityRole="radiogroup">
              {CANCEL_REASONS.map((r) => {
                const active = r === reason
                return (
                  <PressableArea
                    key={r}
                    onPress={() => setReason(r)}
                    style={[styles.reason, active && styles.reasonActive]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={styles.reasonText}>{r}</Text>
                  </PressableArea>
                )
              })}
            </View>
            <View style={styles.row}>
              <Button
                label="Keep Booking"
                variant="secondary"
                style={styles.flex}
                onPress={() => setCancelOpen(false)}
              />
              <Button
                label="Cancel Booking"
                disabled={!reason}
                style={styles.flex}
                onPress={() => {
                  if (!reason) return
                  cancelBooking(b.id, reason)
                  setCancelOpen(false)
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  )
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.between}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.lineStrong]}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  success: {
    flexDirection: "row",
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSoft,
  },
  successTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.successText },
  successText: { fontFamily: fonts.body, fontSize: 13, color: colors.successText },
  when: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  whenDate: { fontFamily: fonts.title, fontSize: 18, color: colors.foreground },
  mapBox: { height: 150, borderRadius: radius.md, overflow: "hidden" },
  driver: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  plate: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.foreground,
    backgroundColor: colors.card,
  },
  plateText: { fontFamily: fonts.mono, fontSize: 13, color: colors.foreground, letterSpacing: 1 },
  call: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  reminder: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  lineLabel: { fontFamily: fonts.body, fontSize: 14, color: colors.mutedForeground },
  lineValue: { fontFamily: fonts.mono, fontSize: 14, color: colors.foreground },
  lineStrong: { fontFamily: fonts.title, fontSize: 18 },
  dev: {
    gap: 8,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  devHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  devTitle: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.mutedForeground },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "center",
    padding: 20,
  },
  dialog: {
    gap: 14,
    padding: 20,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
  },
  reasons: { gap: 8 },
  reason: {
    minHeight: 48,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonActive: { borderColor: colors.primary, backgroundColor: colors.blush },
  reasonText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.foreground },
}))
