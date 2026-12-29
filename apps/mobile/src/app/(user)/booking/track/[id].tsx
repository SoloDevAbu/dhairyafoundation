import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft, MapPinCheck, Phone, Share2, Siren } from "lucide-react-native"
import { Linking, Share, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { DriverAvatar } from "@/components/ambulance"
import { callSos, SOS_NUMBER } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { BOOKING_STATUS_LABELS, CATEGORY_LABELS } from "@/features/booking/catalog"
import { formatIstTime } from "@/features/booking/schedule"
import { etaMinutes, formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useLeg } from "@/features/maps/use-leg"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { getLiveLocation } from "@/services/ambulance"

/**
 * Live tracking (Uber / Ola style): the driver's real position and the road
 * still ahead, first to the pickup, then to the drop. The server shares the
 * position only from `driver_en_route` until the trip ends.
 */
export default function TrackScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { bookings } = useBooking()
  const b = bookings.find((x) => x.id === id)

  const tracking =
    b?.status === "driver_en_route" ||
    b?.status === "arrived_at_pickup" ||
    b?.status === "in_progress"
  const live = useLoad(tracking ? id : null, () => getLiveLocation(id), 5_000)
  const position = live.data?.active ? live.data.position : null
  const { route } = useLeg(
    position,
    b
      ? b.status === "in_progress"
        ? b.destination.coords
        : b.pickup.coords
      : null
  )

  if (!b) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.muted}>Booking not found.</Text>
      </View>
    )
  }

  const toPickup = b.status === "driver_en_route" || b.status === "confirmed"
  const arrived = b.status === "arrived_at_pickup"
  const moving = b.status === "driver_en_route" || b.status === "in_progress"
  const done = b.status === "completed"

  const remainingKm = route?.distanceKm ?? null
  const eta = remainingKm === null ? null : etaMinutes(remainingKm)
  const arriveAt = eta === null ? null : formatIstTime(Date.now() + eta * 60_000)

  const title = done
    ? "Trip completed"
    : arrived
      ? "Your ambulance has arrived"
      : !tracking
        ? BOOKING_STATUS_LABELS[b.status]
        : eta === null
          ? toPickup
            ? "Your ambulance is on the way"
            : "On the way to drop"
          : toPickup
            ? `Arriving in about ${eta} min`
            : `About ${eta} min to drop`
  const subtitle = done
    ? `Reached ${b.destination.name}`
    : arrived
      ? `Meet ${b.driver.name.split(" ")[0]} at the pickup point`
      : !moving
        ? ""
        : remainingKm === null
          ? "Waiting for the driver's location…"
          : toPickup
            ? `${formatKm(remainingKm)} away · at pickup by ${arriveAt}`
            : `${formatKm(remainingKm)} left · reach ${b.destination.name} by ${arriveAt}`

  const callDriver = () =>
    Linking.openURL(`tel:${b.driver.phone}`).catch(() =>
      showAlert("Unable to place call", `Please dial ${b.driver.phone}.`)
    )

  const share = () =>
    Share.share({
      message: `I am travelling in a Dhairya Foundation ambulance (${b.driver.vehicleNumber}, driver ${b.driver.name}). Booking ${b.code}. Drop: ${b.destination.name}.`,
    }).catch(() => undefined)

  const sheetHeight = 300

  return (
    <View style={styles.flex}>
      <RouteMap
        pickup={toPickup || arrived ? b.pickup.coords : null}
        pickupLabel={toPickup ? "Pickup" : undefined}
        drop={toPickup ? null : b.destination.coords}
        dropLabel={toPickup ? undefined : b.destination.name}
        route={arrived ? null : route?.path}
        vehicle={
          position
            ? {
                position,
                heading: live.data?.heading ?? 0,
                title: b.driver.vehicleNumber,
              }
            : null
        }
        followVehicle={moving}
        padding={{ top: insets.top + 90, right: 56, bottom: sheetHeight + 24, left: 56 }}
      />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <PressableArea
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/trip"))}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={colors.foreground} />
        </PressableArea>
        {tracking && position && !live.data?.stale ? (
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
        ) : null}
        <PressableArea
          onPress={callSos}
          style={styles.sos}
          accessibilityRole="button"
          accessibilityLabel={`Call emergency number ${SOS_NUMBER}`}
        >
          <Siren size={16} color={colors.primaryForeground} />
          <Text style={styles.sosText}>{SOS_NUMBER}</Text>
        </PressableArea>
      </View>

      <View style={[styles.sheet, { minHeight: sheetHeight, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.handle} />
        <View style={styles.head}>
          <View style={styles.flex}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
          </View>
          {arrived ? <MapPinCheck size={28} color={colors.successText} /> : null}
        </View>

        {tracking && live.data?.stale && live.data.updatedAt ? (
          <Text style={styles.warn}>
            Driver&apos;s phone is offline. Last seen at{" "}
            {formatIstTime(live.data.updatedAt)}.
          </Text>
        ) : tracking && live.error ? (
          <Text style={styles.warn}>{live.error.message}</Text>
        ) : null}

        <View style={styles.driver}>
          <DriverAvatar name={b.driver.name} size={48} />
          <View style={styles.flex}>
            <Text style={styles.name}>{b.driver.name}</Text>
            <Text style={styles.muted}>
              {b.driver.category
                ? `${CATEGORY_LABELS[b.driver.category]} · `
                : ""}
              {b.driver.vehicleModel}
            </Text>
          </View>
          <View style={styles.plate}>
            <Text style={styles.plateText}>{b.driver.vehicleNumber}</Text>
          </View>
        </View>

        {done ? (
          <Button
            label="Payment & Rating"
            onPress={() => router.replace({ pathname: "/trip-completed", params: { id: b.id } })}
          />
        ) : (
          <View style={styles.actions}>
            {b.driver.phone ? (
              <Button
                label="Call Driver"
                variant="success"
                icon={<Phone size={18} color={colors.primaryForeground} />}
                onPress={callDriver}
                style={styles.flex}
              />
            ) : null}
            <Button
              label="Share Trip"
              variant="secondary"
              icon={<Share2 size={18} color={colors.foreground} />}
              onPress={share}
              style={styles.flex}
            />
          </View>
        )}
        {b.status === "confirmed" ? (
          <Text style={styles.muted}>
            Live location appears when the driver leaves for your pickup.
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  back: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.inverse,
    elevation: 5,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  liveText: { fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1, color: colors.inverseForeground },
  sos: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    elevation: 5,
  },
  sosText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.primaryForeground },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 16,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: colors.card,
    elevation: 14,
  },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  warn: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.warning },
  driver: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  plate: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.foreground,
  },
  plateText: { fontFamily: fonts.mono, fontSize: 13, color: colors.foreground, letterSpacing: 1 },
  actions: { flexDirection: "row", gap: 8 },
}))
