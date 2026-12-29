import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft, Banknote, CornerUpRight, Phone } from "lucide-react-native"
import { useState } from "react"
import {
  ActivityIndicator,
  Linking,
  Modal,
  Text,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { RouteSummary } from "@/components/ambulance"
import { AppAlertHost } from "@/components/common"
import { Button, Input, PressableArea } from "@/components/ui"
import { BOOKING_STATUS_LABELS } from "@/features/booking/catalog"
import { inrFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import { etaMinutes, formatKm, type LatLng } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useLeg } from "@/features/maps/use-leg"
import { useRider } from "@/features/rider/rider-context"
import { readGps } from "@/features/rider/use-publish-location"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { cancelBooking, getBookingExtras } from "@/services/ambulance"
import type { ApiResult } from "@/services/api"
import {
  type JourneyStep,
  moveJourney,
  publishLocation,
  requestFareChange,
} from "@/services/driver"

const openNavigation = (to: LatLng) =>
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${to.latitude},${to.longitude}&travelmode=driving`
  ).catch(() => showAlert("Unable to open maps", "Please try again."))

const CANCEL_REASONS = ["Vehicle problem", "I am not available"]

/**
 * Driver journey: shortest road route on the map (to pickup, then to drop),
 * turn-by-turn in Google Maps, and the step button
 * Start Pickup → Arrived → Start Trip → Complete Trip.
 */
export default function JourneyScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const {
    journeys,
    activeJourney,
    refresh,
    loading,
    position,
    locationProblem,
  } = useRider()
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<"collect" | "fare" | null>(null)
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const j = journeys.find((x) => x.id === id)

  const live =
    j?.status === "driver_en_route" ||
    j?.status === "arrived_at_pickup" ||
    j?.status === "in_progress"
  const toPickup = j?.status === "confirmed" || j?.status === "driver_en_route"
  const { route } = useLeg(
    live && j.status !== "arrived_at_pickup" ? position : null,
    j ? (toPickup ? j.pickup.coords : j.destination.coords) : null
  )
  const extras = useLoad(live ? id : null, () => getBookingExtras(id), 15_000)
  const pendingFare = extras.data?.fareChange ?? null

  if (!j) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={styles.muted}>Journey not found.</Text>
            <Button
              label="Back to Today"
              variant="secondary"
              onPress={() => router.replace("/duty")}
            />
          </>
        )}
      </View>
    )
  }

  const moving = j.status === "driver_en_route" || j.status === "in_progress"
  const target = toPickup ? j.pickup : j.destination
  const otherLive = activeJourney && activeJourney.id !== j.id

  const run = async (title: string, action: () => Promise<ApiResult<unknown>>) => {
    setBusy(true)
    const result = await action()
    await refresh()
    setBusy(false)
    if (!result.ok) showAlert(title, result.message)
    return result.ok
  }
  const move = (next: JourneyStep, collectedPaise?: number) =>
    run("Not updated", () => moveJourney(j.id, next, collectedPaise))

  /** The server starts a pickup only with a fresh position. */
  const startPickup = () =>
    run("Pickup not started", async () => {
      const gps = await readGps()
      if (!gps.ok) return gps
      const sent = await publishLocation(gps.data)
      if (!sent.ok) return sent
      return moveJourney(j.id, "driver_en_route")
    })

  const finish = async (collectedPaise?: number) => {
    setDialog(null)
    if (await move("completed", collectedPaise)) {
      router.replace({ pathname: "/ride-receipt/[id]", params: { id: j.id } })
    }
  }

  const openDialog = (kind: "collect" | "fare") => {
    setAmount(kind === "collect" ? String(j.farePaise / 100) : "")
    setReason("")
    setDialog(kind)
  }

  const step = () => {
    if (j.status === "confirmed") {
      if (otherLive) {
        showAlert(
          "Finish your live journey first",
          "You can start this pickup after your live journey is complete."
        )
        return
      }
      void startPickup()
    } else if (j.status === "driver_en_route") {
      void move("arrived_at_pickup")
    } else if (j.status === "arrived_at_pickup") {
      void move("in_progress")
    } else if (j.status === "in_progress") {
      if (j.paymentMethod === "cash") {
        openDialog("collect")
        return
      }
      showAlert("Complete this trip?", "The user pays online.", [
        { text: "Not yet", style: "cancel" },
        { text: "Complete", onPress: () => void finish() },
      ])
    }
  }

  const confirmDialog = async () => {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(amount.trim())) {
      showAlert("Check the amount", "Enter the amount in rupees, like 1250.")
      return
    }
    const paise = Math.round(Number(amount) * 100)
    if (dialog === "collect") {
      await finish(paise)
      return
    }
    if (reason.trim().length < 3) {
      showAlert("Add a reason", "Tell the user why the fare changes.")
      return
    }
    setDialog(null)
    await run("Fare change not sent", () =>
      requestFareChange(j.id, paise, reason.trim())
    )
    await extras.reload()
  }

  const confirmCancel = () =>
    showAlert(
      "Cancel this journey?",
      "The user is told at once and must find another ambulance. Choose a reason.",
      [
        ...CANCEL_REASONS.map((text) => ({
          text,
          onPress: () => void run("Not cancelled", () => cancelBooking(j.id, text)),
        })),
        { text: "Keep Journey", style: "cancel" as const },
      ]
    )

  const stepLabel =
    j.status === "confirmed"
      ? "Start Pickup"
      : j.status === "driver_en_route"
        ? "Arrived at Pickup"
        : j.status === "arrived_at_pickup"
          ? "Start Trip"
          : j.status === "in_progress"
            ? "Complete Trip"
            : null

  const sheet = 330

  return (
    <View style={styles.flex}>
      <RouteMap
        pickup={toPickup ? j.pickup.coords : null}
        pickupLabel={toPickup ? "Pickup" : undefined}
        drop={toPickup ? null : j.destination.coords}
        dropLabel={toPickup ? undefined : j.destination.name}
        route={route?.path}
        vehicle={
          live && position
            ? {
                position,
                heading: Math.max(0, position.heading ?? 0),
                title: "You",
              }
            : null
        }
        followVehicle={moving}
        padding={{ top: insets.top + 90, right: 56, bottom: sheet + 24, left: 56 }}
      />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <PressableArea
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/duty"))}
          style={styles.round}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={colors.foreground} />
        </PressableArea>
        {live || j.status === "confirmed" ? (
          <PressableArea
            onPress={() => openNavigation(target.coords)}
            style={styles.navigate}
            accessibilityRole="button"
            accessibilityLabel={`Navigate to ${target.name} in Google Maps`}
          >
            <CornerUpRight size={18} color={colors.primaryForeground} />
            <Text style={styles.navigateText}>Navigate</Text>
          </PressableArea>
        ) : null}
      </View>

      <View style={[styles.sheet, { minHeight: sheet, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.handle} />
        <View style={styles.between}>
          <View style={styles.flex}>
            <Text style={styles.title}>
              {moving && route
                ? `${etaMinutes(route.distanceKm)} min · ${formatKm(route.distanceKm)}`
                : BOOKING_STATUS_LABELS[j.status]}
            </Text>
            <Text style={styles.muted}>
              {moving
                ? `To ${target.name}`
                : `${relativeIstDate(j.scheduledStart)} · pickup ${formatIstTime(j.scheduledStart)} · ${j.code}`}
            </Text>
          </View>
          {j.patient.phone ? (
            <PressableArea
              onPress={() =>
                Linking.openURL(`tel:${j.patient.phone}`).catch(() =>
                  showAlert("Unable to place call", `Please dial ${j.patient.phone}.`)
                )
              }
              style={styles.call}
              accessibilityRole="button"
              accessibilityLabel={`Call ${j.patient.name}`}
            >
              <Phone size={20} color={colors.primaryForeground} />
            </PressableArea>
          ) : null}
        </View>

        <RouteSummary
          pickup={j.pickup.name}
          pickupDetail={j.pickup.detail}
          drop={j.destination.name}
          dropDetail={j.destination.detail}
          compact
        />

        <View style={styles.fare}>
          <Banknote size={18} color={colors.successText} />
          <Text style={styles.fareText}>
            {inrFromPaise(j.farePaise)} · {j.paymentMethod === "cash" ? "collect cash after trip" : "paid online by user"}
          </Text>
        </View>

        {live && locationProblem ? (
          <Text style={styles.warn}>
            Your live location is not shared. {locationProblem}
          </Text>
        ) : null}
        {pendingFare ? (
          <Text style={styles.muted}>
            Waiting for the user to approve {inrFromPaise(pendingFare.proposedPaise)}.
          </Text>
        ) : null}

        {stepLabel ? (
          <Button
            label={stepLabel}
            variant={j.status === "in_progress" ? "success" : "primary"}
            loading={busy}
            onPress={step}
          />
        ) : null}
        {live && !pendingFare && extras.data && j.paymentMethod === "cash" ? (
          <Button
            label="Ask to Change Fare"
            variant="ghost"
            disabled={busy}
            onPress={() => openDialog("fare")}
          />
        ) : null}
        {j.status === "confirmed" ? (
          <Button
            label="Cancel Journey"
            variant="ghost"
            disabled={busy}
            onPress={confirmCancel}
          />
        ) : null}
        {j.status === "confirmed" ? (
          <Text style={styles.muted}>
            Start pickup up to 60 minutes before the pickup time. Keep the app
            open while driving so the patient sees your live location.
          </Text>
        ) : null}
      </View>

      <Modal
        visible={dialog !== null}
        transparent
        onRequestClose={() => setDialog(null)}
      >
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.title}>
              {dialog === "collect" ? "Cash collected" : "Change the fare"}
            </Text>
            <Text style={styles.muted}>
              {dialog === "collect"
                ? `Agreed fare: ${inrFromPaise(j.farePaise)}. Enter what you really collected. The NGO checks any difference.`
                : `Agreed fare: ${inrFromPaise(j.farePaise)}. The new fare counts only after the user approves it.`}
            </Text>
            <Input
              label="Amount (₹)"
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              mono
              autoFocus
            />
            {dialog === "fare" ? (
              <Input
                label="Reason"
                value={reason}
                onChangeText={setReason}
                placeholder="e.g. Extra stop at a clinic"
                maxLength={500}
              />
            ) : null}
            <View style={styles.row}>
              <Button
                label="Back"
                variant="secondary"
                onPress={() => setDialog(null)}
                style={styles.flex}
              />
              <Button
                label={dialog === "collect" ? "Complete Trip" : "Send"}
                onPress={confirmDialog}
                style={styles.flex}
              />
            </View>
          </View>
        </View>
        <AppAlertHost />
      </Modal>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  warn: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.warning },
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
  center: { flex: 1, gap: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  between: { flexDirection: "row", alignItems: "center", gap: 12 },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  round: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  navigate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.inverse,
    elevation: 5,
  },
  navigateText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.inverseForeground },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.card,
    elevation: 14,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  title: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  call: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
    alignItems: "center",
    justifyContent: "center",
  },
  fare: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.successSoft,
  },
  fareText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.successText },
}))
