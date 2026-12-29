import { router } from "expo-router"
import {
  ArrowRight,
  Clock,
  Hospital,
  LocateFixed,
  Navigation,
  Phone,
  Route as RouteIcon,
  Search,
} from "lucide-react-native"
import { useMemo, useState } from "react"
import {
  ActivityIndicator,
  ScrollView,
  Text,
  View,
} from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

import {
  BookingCard,
  callHelpline,
  HelplineButton,
  RouteSummary,
} from "@/components/ambulance"
import { callSos, SOS_NUMBER } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { PLACES } from "@/features/booking/catalog"
import { countdown, useNow } from "@/features/booking/use-now"
import { distanceKm, formatDuration, formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useRoute } from "@/features/maps/use-route"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Ambulance tab (V2): where you are, where to go, the shortest road route,
 * then one request that reaches every verified driver in the pickup city.
 */
export default function AmbulanceHomeScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const now = useNow()
  const {
    pickup,
    locating,
    locate,
    destination,
    setDestination,
    city,
    cityError,
    intakeOpen,
    activeRequest,
    liveBooking,
    bookings,
    loading,
    error,
    refresh,
    createRequest,
  } = useBooking()
  const [sending, setSending] = useState(false)

  const { route, loading: routing } = useRoute(
    pickup?.coords,
    destination?.coords
  )

  const nextBooking = bookings
    .filter((b) => b.status === "confirmed")
    .sort((a, b) => a.scheduledStart - b.scheduledStart)[0]

  const nearbyHospitals = useMemo(
    () =>
      pickup
        ? PLACES.filter((p) => p.kind === "hospital")
            .map((p) => ({ p, km: distanceKm(pickup.coords, p.coords) }))
            .sort((a, b) => a.km - b.km)
            .slice(0, 3)
        : [],
    [pickup]
  )

  if (!pickup) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loadingText}>Finding your location…</Text>
      </SafeAreaView>
    )
  }

  const submit = async () => {
    setSending(true)
    const res = await createRequest()
    setSending(false)
    if (!res.ok) {
      showAlert("Request not sent", res.message, [
        { text: "OK", style: "cancel" },
        { text: "Call Helpline", onPress: callHelpline },
      ])
      return
    }
    router.push({ pathname: "/request/[id]", params: { id: res.data } })
  }

  const openSearch = (mode: "pickup" | "drop") =>
    router.push({ pathname: "/book/place", params: { mode } })

  const sheetBottom = 330

  return (
    <View style={styles.flex}>
      <RouteMap
        pickup={pickup.coords}
        drop={destination?.coords}
        dropLabel={destination ? shortName(destination.name) : undefined}
        route={route?.path}
        showUserLocation={pickup.live}
        padding={{
          top: insets.top + 150,
          right: 56,
          bottom: sheetBottom + 24,
          left: 56,
        }}
      />

      {/* Top: pickup / destination search card + emergency */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.searchCard}>
          <View style={styles.rail}>
            <View style={styles.dot} />
            <View style={styles.railLine} />
            <View style={styles.square} />
          </View>
          <View style={styles.flex}>
            <PressableArea
              onPress={() => openSearch("pickup")}
              style={styles.field}
              accessibilityRole="button"
              accessibilityLabel={`Pickup: ${pickup.name}. Change pickup`}
            >
              <Text style={styles.fieldLabel}>Pickup</Text>
              <Text style={styles.fieldValue} numberOfLines={1}>
                {pickup.name}
              </Text>
            </PressableArea>
            <View style={styles.divider} />
            <PressableArea
              onPress={() => openSearch("drop")}
              style={styles.field}
              accessibilityRole="button"
              accessibilityLabel={
                destination
                  ? `Drop: ${destination.name}. Change drop`
                  : "Where to? Choose hospital or drop"
              }
            >
              {destination ? (
                <>
                  <Text style={styles.fieldLabel}>Drop</Text>
                  <Text style={styles.fieldValue} numberOfLines={1}>
                    {destination.name}
                  </Text>
                </>
              ) : (
                <View style={styles.whereTo}>
                  <Search size={16} color={colors.mutedForeground} />
                  <Text style={styles.whereText}>Where to? Hospital or city</Text>
                </View>
              )}
            </PressableArea>
          </View>
          <PressableArea
            onPress={locate}
            disabled={locating}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Use my current location as pickup"
            style={styles.iconBtn}
          >
            {locating ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <LocateFixed size={18} color={colors.foreground} />
            )}
          </PressableArea>
        </View>
        <PressableArea
          onPress={callSos}
          style={styles.sos}
          accessibilityRole="button"
          accessibilityLabel={`Call emergency number ${SOS_NUMBER}`}
        >
          <Phone size={16} color={colors.primaryForeground} />
          <Text style={styles.sosText}>{SOS_NUMBER}</Text>
        </PressableArea>
      </View>

      {/* Bottom sheet */}
      <View style={[styles.sheet, { maxHeight: sheetBottom + 140 }]}>
        <View style={styles.handle} />
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.sheetContent}
        >
          {loading ? (
            <View style={styles.block}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.sub, styles.textCenter]}>
                Checking your bookings…
              </Text>
            </View>
          ) : error && bookings.length === 0 && !activeRequest ? (
            <View style={styles.block}>
              <Text style={styles.title}>Could not load your bookings</Text>
              <Text style={styles.sub}>{error.message}</Text>
              <Button label="Try Again" onPress={refresh} />
              <HelplineButton />
            </View>
          ) : liveBooking ? (
            <View style={styles.block}>
              <Text style={styles.title}>Your ambulance is on the move</Text>
              <Text style={styles.sub}>
                {liveBooking.driver.name} · {liveBooking.code}
              </Text>
              <Button
                label="Track Live"
                icon={<Navigation size={18} color={colors.primaryForeground} />}
                onPress={() =>
                  router.push({
                    pathname: "/booking/track/[id]",
                    params: { id: liveBooking.id },
                  })
                }
              />
            </View>
          ) : activeRequest ? (
            <View style={styles.block}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>Request open</Text>
                <View style={styles.timer}>
                  <Clock size={14} color={colors.primary} />
                  <Text style={styles.timerText}>
                    {countdown(activeRequest.expiresAt, now)}
                  </Text>
                </View>
              </View>
              <Text style={styles.sub}>
                {activeRequest.accepted} of {activeRequest.recipients} drivers
                accepted · compare and choose
              </Text>
              <RouteSummary
                pickup={activeRequest.pickup.name}
                drop={activeRequest.destination.name}
                compact
              />
              <Button
                label="View Responses"
                icon={<ArrowRight size={18} color={colors.primaryForeground} />}
                onPress={() =>
                  router.push({
                    pathname: "/request/[id]",
                    params: { id: activeRequest.id },
                  })
                }
              />
            </View>
          ) : destination ? (
            <View style={styles.block}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>Trip preview</Text>
                <PressableArea
                  onPress={() => setDestination(null)}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.link}>Clear</Text>
                </PressableArea>
              </View>
              <View style={styles.stats}>
                <View style={styles.stat}>
                  <RouteIcon size={16} color={colors.mutedForeground} />
                  <Text style={styles.statValue}>
                    {route ? formatKm(route.distanceKm) : "—"}
                  </Text>
                  <Text style={styles.statLabel}>shortest road</Text>
                </View>
                <View style={styles.stat}>
                  <Clock size={16} color={colors.mutedForeground} />
                  <Text style={styles.statValue}>
                    {route ? formatDuration(route.durationMin) : "—"}
                  </Text>
                  <Text style={styles.statLabel}>drive time</Text>
                </View>
              </View>
              {route && !route.onRoad ? (
                <Text style={styles.note}>
                  Road map unavailable: showing an approximate route.
                </Text>
              ) : null}
              {intakeOpen === false ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>
                    Ambulance requests from the app are not open yet. Call our
                    helpline and we will send an ambulance.
                  </Text>
                  <HelplineButton />
                </View>
              ) : cityError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{cityError.message}</Text>
                  <HelplineButton />
                </View>
              ) : (
                <Text style={styles.sub}>
                  Your request goes to every verified ambulance in{" "}
                  <Text style={styles.strong}>{city?.label ?? "your city"}</Text>.
                  Drivers send their price, then you choose the driver and a
                  time.
                </Text>
              )}
              <Button
                label={routing ? "Finding shortest route…" : "Request Ambulance"}
                loading={routing || sending}
                disabled={!city || intakeOpen === false}
                onPress={submit}
              />
            </View>
          ) : (
            <View style={styles.block}>
              <Text style={styles.title}>Where should we take you?</Text>
              <Text style={styles.sub}>
                {city
                  ? `Verified ambulances serve ${city.label}.`
                  : (cityError?.message ?? "Checking your pickup area…")}
              </Text>
              <View style={styles.quick}>
                {nearbyHospitals.map(({ p, km }) => (
                  <PressableArea
                    key={p.id}
                    onPress={() => setDestination(p)}
                    style={styles.quickRow}
                    accessibilityRole="button"
                    accessibilityLabel={`Go to ${p.name}`}
                  >
                    <View style={styles.quickIcon}>
                      <Hospital size={18} color={colors.primary} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.quickName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.quickDetail} numberOfLines={1}>
                        {p.detail}
                      </Text>
                    </View>
                    <Text style={styles.quickKm}>{formatKm(km)}</Text>
                  </PressableArea>
                ))}
              </View>
              {nextBooking ? (
                <>
                  <Text style={styles.section}>Next booking</Text>
                  <BookingCard
                    booking={nextBooking}
                    onPress={() =>
                      router.push({
                        pathname: "/booking/[id]",
                        params: { id: nextBooking.id },
                      })
                    }
                  />
                </>
              ) : null}
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  )
}

const shortName = (name: string) =>
  name.length > 22 ? `${name.slice(0, 21)}…` : name

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: colors.background,
  },
  loadingText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.mutedForeground },
  top: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  searchCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 6,
  },
  rail: { alignItems: "center", alignSelf: "stretch", paddingVertical: 20 },
  dot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: colors.success,
  },
  railLine: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 3 },
  square: { width: 10, height: 10, borderRadius: 2, backgroundColor: colors.mapRoute },
  field: { minHeight: 48, justifyContent: "center" },
  fieldLabel: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.mutedForeground },
  fieldValue: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  divider: { height: 1, backgroundColor: colors.border },
  whereTo: { flexDirection: "row", alignItems: "center", gap: 8 },
  whereText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.mutedForeground },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sos: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    elevation: 6,
  },
  sosText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.primaryForeground },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    elevation: 14,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  sheetContent: { paddingTop: 12, paddingBottom: 16 },
  block: { gap: 14 },
  textCenter: { textAlign: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: fonts.title, fontSize: 20, color: colors.foreground },
  sub: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
  strong: { fontFamily: fonts.bodySemi, color: colors.foreground },
  link: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.primary },
  note: { fontFamily: fonts.body, fontSize: 12, color: colors.warning },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  timerText: { fontFamily: fonts.mono, fontSize: 13, color: colors.primary },
  stats: {
    flexDirection: "row",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
  },
  stat: { flex: 1, alignItems: "center", paddingVertical: 12, gap: 2 },
  statValue: { fontFamily: fonts.title, fontSize: 17, color: colors.foreground },
  statLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.mutedForeground },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
  },
  errorText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.destructive },
  quick: { gap: 4 },
  quickRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  quickName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  quickDetail: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  quickKm: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  section: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground, marginTop: 4 },
}))
