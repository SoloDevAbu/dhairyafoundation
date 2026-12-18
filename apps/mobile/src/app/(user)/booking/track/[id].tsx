import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft, MapPinCheck, Phone, Share2, Siren } from "lucide-react-native"
import { Alert, Linking, Share, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { DriverAvatar } from "@/components/ambulance"
import { callSos, SOS_NUMBER } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { formatIstTime } from "@/features/booking/schedule"
import { etaMinutes, formatKm, pointAlong } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Live tracking (Uber / Ola style): the ambulance moves along the shortest
 * road route, first to the pickup, then to the drop. Tracking exists only
 * from `driver_en_route` until the trip ends (docs/booking-state-machines.md).
 */
export default function TrackScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { bookings } = useBooking()
  const b = bookings.find((x) => x.id === id)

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
  const tracking = moving || arrived

  const leg = b.leg ?? (toPickup ? [] : b.route)
  const along = leg.length ? pointAlong(leg, b.progress) : null
  const remainingKm = (b.legKm ?? b.distanceKm) * (1 - b.progress)
  const eta = etaMinutes(remainingKm)
  const arriveAt = Date.now() + eta * 60_000

  const title = done
    ? "Trip completed"
    : arrived
      ? "Your ambulance has arrived"
      : toPickup
        ? `Arriving in ${eta} min`
        : `${eta} min to drop`
  const subtitle = done
    ? `Reached ${b.destination.name}`
    : arrived
      ? `Meet ${b.driver.name.split(" ")[0]} at the pickup point`
      : toPickup
        ? `${formatKm(remainingKm)} away · at pickup by ${formatIstTime(arriveAt)}`
        : `${formatKm(remainingKm)} left · reach ${b.destination.name} by ${formatIstTime(arriveAt)}`

  const callDriver = () =>
    Linking.openURL(`tel:${b.driver.phone}`).catch(() =>
      Alert.alert("Unable to place call", `Please dial ${b.driver.phone}.`)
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
        route={leg.length ? leg : null}
        vehicle={
          along && tracking
            ? {
                position: along.position,
                heading: along.heading,
                done: along.done,
                ahead: along.ahead,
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
        {tracking ? (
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
            <Text style={styles.muted}>{subtitle}</Text>
          </View>
          {arrived ? <MapPinCheck size={28} color={colors.successText} /> : null}
        </View>

        {moving ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(b.progress * 100)}%` }]} />
          </View>
        ) : null}

        <View style={styles.driver}>
          <DriverAvatar initials={b.driver.initials} verified={b.driver.verified} size={48} />
          <View style={styles.flex}>
            <Text style={styles.name}>{b.driver.name}</Text>
            <Text style={styles.muted}>
              {CATEGORY_LABELS[b.driver.category]} · {b.driver.vehicleModel}
            </Text>
          </View>
          <View style={styles.plate}>
            <Text style={styles.plateText}>{b.driver.vehicleNumber}</Text>
          </View>
        </View>

        {done ? (
          <Button
            label="Pay & Rate Trip"
            onPress={() => router.replace({ pathname: "/trip-completed", params: { id: b.id } })}
          />
        ) : (
          <View style={styles.actions}>
            <Button
              label="Call Driver"
              variant="success"
              icon={<Phone size={18} color={colors.primaryForeground} />}
              onPress={callDriver}
              style={styles.flex}
            />
            <Button
              label="Share Trip"
              variant="secondary"
              icon={<Share2 size={18} color={colors.foreground} />}
              onPress={share}
              style={styles.flex}
            />
          </View>
        )}
        {!tracking && !done ? (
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
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.secondary, overflow: "hidden" },
  progressFill: { height: 4, backgroundColor: colors.primary },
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
