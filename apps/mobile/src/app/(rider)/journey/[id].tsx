import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft, Banknote, CornerUpRight, Phone } from "lucide-react-native"
import { Alert, Linking, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { RouteSummary } from "@/components/ambulance"
import { Button, PressableArea } from "@/components/ui"
import { BOOKING_STATUS_LABELS } from "@/features/booking/catalog"
import { inrFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import { etaMinutes, formatKm, type LatLng, pointAlong } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useRoute } from "@/features/maps/use-route"
import { MOCK_RIDER, useRider } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const openNavigation = (to: LatLng) =>
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${to.latitude},${to.longitude}&travelmode=driving`
  ).catch(() => Alert.alert("Unable to open maps"))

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
  const { journeys, activeJourney, startPickup, markArrived, startTrip, complete } = useRider()
  const j = journeys.find((x) => x.id === id)

  const toPickup = j?.status === "confirmed" || j?.status === "driver_en_route"
  const from = j ? (toPickup ? MOCK_RIDER.base : j.pickup.coords) : null
  const to = j ? (toPickup ? j.pickup.coords : j.destination.coords) : null
  const { route } = useRoute(from, to)

  if (!j) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>Journey not found.</Text>
      </View>
    )
  }

  const moving = j.status === "driver_en_route" || j.status === "in_progress"
  const along = route && moving ? pointAlong(route.path, j.progress) : null
  const remainingKm = route ? route.distanceKm * (1 - (moving ? j.progress : 0)) : 0
  const target = toPickup ? j.pickup : j.destination
  const otherLive = activeJourney && activeJourney.id !== j.id

  const step = () => {
    if (j.status === "confirmed") {
      if (otherLive) {
        Alert.alert("Finish your live journey first")
        return
      }
      startPickup(j.id)
    } else if (j.status === "driver_en_route") {
      markArrived(j.id)
    } else if (j.status === "arrived_at_pickup") {
      startTrip(j.id)
    } else if (j.status === "in_progress") {
      Alert.alert(
        "Complete this trip?",
        j.paymentMethod === "cash"
          ? `Collect ${inrFromPaise(j.farePaise)} in cash from the patient's family.`
          : "The user pays online in the app.",
        [
          { text: "Not yet", style: "cancel" },
          {
            text: "Complete",
            onPress: () => {
              const trip = complete(j.id)
              if (trip) router.replace({ pathname: "/ride-receipt/[id]", params: { id: trip.id } })
            },
          },
        ]
      )
    }
  }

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
          along
            ? { position: along.position, heading: along.heading, done: along.done, ahead: along.ahead }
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
        {j.status !== "completed" && j.status !== "cancelled" ? (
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
              {moving
                ? `${etaMinutes(remainingKm)} min · ${formatKm(remainingKm)}`
                : BOOKING_STATUS_LABELS[j.status]}
            </Text>
            <Text style={styles.muted}>
              {moving
                ? `To ${target.name}`
                : `${relativeIstDate(j.start)} · pickup ${formatIstTime(j.start)} · ${j.code}`}
            </Text>
          </View>
          <PressableArea
            onPress={() =>
              Linking.openURL(`tel:${j.patientPhone}`).catch(() =>
                Alert.alert("Unable to place call")
              )
            }
            style={styles.call}
            accessibilityRole="button"
            accessibilityLabel={`Call ${j.patientName}`}
          >
            <Phone size={20} color={colors.primaryForeground} />
          </PressableArea>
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

        {stepLabel ? (
          <Button
            label={stepLabel}
            variant={j.status === "in_progress" ? "success" : "primary"}
            onPress={step}
          />
        ) : null}
        {j.status === "confirmed" ? (
          <Text style={styles.muted}>
            Start pickup up to 60 minutes before the pickup time. The patient sees
            your live location from then.
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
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
