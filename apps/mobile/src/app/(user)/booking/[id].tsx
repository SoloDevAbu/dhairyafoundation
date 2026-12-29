import { router, useLocalSearchParams } from "expo-router"
import {
  BellRing,
  CalendarClock,
  CircleCheck,
  Navigation,
  Phone,
} from "lucide-react-native"
import { useState } from "react"
import {
  ActivityIndicator,
  Linking,
  Modal,
  Text,
  View,
} from "react-native"

import {
  DriverAvatar,
  HelplineButton,
  RouteSummary,
  StatusTimeline,
  type TimelineStep,
} from "@/components/ambulance"
import { AppAlertHost, ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import {
  BOOKING_STATUS_LABELS,
  CATEGORY_LABELS,
} from "@/features/booking/catalog"
import { FareChangeCard } from "@/features/booking/fare-change-card"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import {
  formatIstDate,
  formatIstTime,
  relativeIstDate,
} from "@/features/booking/schedule"
import type { Booking, BookingStatus } from "@/features/booking/types"
import { formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useRoute } from "@/features/maps/use-route"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { cancelBooking, getBookingExtras } from "@/services/ambulance"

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
  const { bookings, loading, error, refresh } = useBooking()
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState<string | null>(null)

  const [cancelling, setCancelling] = useState(false)

  const b = bookings.find((x) => x.id === id)
  const extras = useLoad(b ? id : null, () => getBookingExtras(id), 20_000)
  const { route } = useRoute(b?.pickup.coords, b?.destination.coords)

  if (!b) {
    return (
      <ScreenContainer header={<ScreenHeader title="Booking" />}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={styles.muted}>
              {error?.message ?? "Booking not found."}
            </Text>
            <Button label="Try Again" onPress={refresh} />
          </>
        )}
      </ScreenContainer>
    )
  }

  const live =
    b.status === "driver_en_route" ||
    b.status === "arrived_at_pickup" ||
    b.status === "in_progress"
  const ended = b.status === "cancelled" || b.status === "no_show"

  const paid =
    b.paymentMethod === "online"
      ? b.paidOnline
      : extras.data?.confirmedFarePaise != null
  const rated = extras.data?.rating != null

  const cancel = async () => {
    if (!reason) return
    setCancelling(true)
    const result = await cancelBooking(b.id, reason)
    await refresh()
    setCancelling(false)
    if (!result.ok) {
      showAlert("Not cancelled", result.message)
      return
    }
    setCancelOpen(false)
  }

  const callDriver = () =>
    Linking.openURL(`tel:${b.driver.phone}`).catch(() =>
      showAlert("Unable to place call", `Please dial ${b.driver.phone}.`)
    )

  const footer =
    b.status === "confirmed" ? (
      <View style={styles.row}>
        {b.responseId ? (
          <Button
            label="Change Time"
            variant="secondary"
            style={styles.flex}
            onPress={() =>
              router.push({
                pathname: "/request/schedule/[responseId]",
                params: { responseId: b.responseId!, bookingId: b.id },
              })
            }
          />
        ) : null}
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
    ) : b.status === "completed" && extras.data && (!paid || !rated) ? (
      <Button
        label={paid ? "Rate Your Driver" : "Payment & Rating"}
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

      {extras.data?.fareChange ? (
        <FareChangeCard
          change={extras.data.fareChange}
          currentPaise={b.farePaise}
          onDone={() => Promise.all([extras.reload(), refresh()])}
        />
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
            route={route?.path}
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
          <DriverAvatar name={b.driver.name} size={52} />
          <View style={styles.flex}>
            <Text style={styles.name}>{b.driver.name}</Text>
            <Text style={styles.muted}>
              {b.driver.category
                ? `${CATEGORY_LABELS[b.driver.category]} · `
                : ""}
              {b.driver.vehicleModel}
            </Text>
            <View style={styles.plate}>
              <Text style={styles.plateText}>{b.driver.vehicleNumber}</Text>
            </View>
          </View>
          {b.driver.phone && !ended && b.status !== "completed" ? (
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
          <Text style={styles.section}>{BOOKING_STATUS_LABELS[b.status]}</Text>
          {b.cancelReason ? (
            <Text style={styles.muted}>{b.cancelReason}</Text>
          ) : null}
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
        <Line label="Agreed fare" value={inrFromPaise(b.farePaise)} strong />
        <Line
          label="Payment"
          value={`${b.paymentMethod === "cash" ? "Cash" : "Online"} · ${paid ? "Paid" : "after trip"}`}
        />
      </Card>

      <Button
        label="Report a Problem"
        variant="ghost"
        onPress={() =>
          router.push({ pathname: "/complaint", params: { bookingId: b.id } })
        }
      />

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
                loading={cancelling}
                style={styles.flex}
                onPress={cancel}
              />
            </View>
          </View>
        </View>
        <AppAlertHost />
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
