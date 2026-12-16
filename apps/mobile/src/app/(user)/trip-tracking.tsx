import { router } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { ArrowLeft, Asterisk, Check, Phone, Siren } from "lucide-react-native"
import { type ComponentRef, useEffect, useRef, useState } from "react"
import { Linking, ScrollView, Text, View } from "react-native"
import MapView, { Marker, Polyline } from "react-native-maps"
import { SafeAreaView } from "react-native-safe-area-context"

import { callSos } from "@/components/common"
import { Button, Card, PressableArea } from "@/components/ui"
import {
  AMBULANCE_FARES,
  AMBULANCE_TYPE_LABELS,
} from "@/features/ambulance/ambulance-types"
import { etaMinutes, type LatLng } from "@/features/ambulance/geo"
import { DARK_MAP_STYLE } from "@/features/ambulance/map-style"
import { useTrip } from "@/features/ambulance/trip-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

import type { TripReceiptParams } from "./trip-completed"

/** 10:12 AM */
function clock(ms: number) {
  const d = new Date(ms)
  const h = d.getHours()
  const m = String(d.getMinutes()).padStart(2, "0")
  return `${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}`
}

/** First word of the hospital name, e.g. "VNMC". */
const shortName = (name: string) => name.split(" ")[0] ?? name

/**
 * Live Trip Tracking: opens by itself once the driver enters the user's OTP.
 * Map with pickup → hospital route and the moving ambulance, ETA, trip steps,
 * Call Driver / Emergency SOS, and Complete Trip. Mock data.
 */
export default function TripTrackingScreen() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { state, pickup, reset } = useTrip()
  const map = useRef<ComponentRef<typeof MapView>>(null)
  const route = state.status === "in_progress" ? state.route : null

  useEffect(() => {
    if (!route) return
    map.current?.fitToCoordinates(route, {
      edgePadding: { top: 70, right: 60, bottom: 50, left: 60 },
      animated: false,
    })
    // Fit once per route.
  }, [route])

  if (state.status !== "in_progress") {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.emptyWrap}>
          <Card>
            <Text style={styles.title}>Trip not started yet</Text>
            <Text style={styles.muted}>
              Live tracking starts after the driver enters your trip OTP.
            </Text>
            <Button
              label="Go Back"
              variant="outline"
              onPress={() => router.back()}
            />
          </Card>
        </View>
      </SafeAreaView>
    )
  }

  const { driver, hospital, times, remainingKm } = state
  const reached = remainingKm < 0.05
  const eta = etaMinutes(remainingKm)
  const etaAt = times.reached ?? Date.now() + eta * 60_000
  const hospitalShort = shortName(hospital.name)

  const complete = () => {
    const fare = AMBULANCE_FARES[driver.type]
    const als = driver.type === "advanced_life_support"
    const params: TripReceiptParams = {
      bookingId: state.bookingId,
      hospital: `${hospitalShort} Hospital`,
      droppedAt: clock(etaAt),
      km: state.routeKm.toFixed(1),
      mins: String(etaMinutes(state.routeKm)),
      baseLabel: als
        ? "Base ICU Dispatch + Paramedic"
        : `Base ${AMBULANCE_TYPE_LABELS[driver.type]} Dispatch`,
      base: String(fare.base),
      perKm: String(fare.perKm),
      driver: driver.driverName,
      vehicle: driver.vehicleNumber,
      role: als ? "Paramedic & Driver" : "Driver",
    }
    router.replace({ pathname: "/trip-completed", params })
    reset()
  }

  const steps: {
    label: string
    time: string
    state: "done" | "now" | "next"
  }[] = [
    { label: "Dispatched", time: clock(times.dispatched), state: "done" },
    {
      label: "Arrived at Pickup",
      time: times.arrived ? clock(times.arrived) : "—",
      state: "done",
    },
    {
      label: "En Route to Hospital",
      time: reached ? clock(times.started ?? etaAt) : "Now",
      state: reached ? "done" : "now",
    },
    {
      label: "Reached",
      time: reached ? clock(etaAt) : `~${clock(etaAt)}`,
      state: reached ? "done" : "next",
    },
  ]

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <PressableArea
          onPress={() => router.back()}
          style={styles.back}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={colors.inverseForeground} />
        </PressableArea>
        <View style={styles.flex}>
          <Text style={styles.headerTitle} accessibilityRole="header">
            Live Trip Tracking
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {driver.vehicleNumber} · {driver.driverName}
          </Text>
        </View>
        <View style={styles.live}>
          <Text style={styles.liveText}>{reached ? "ARRIVED" : "LIVE"}</Text>
        </View>
      </View>

      <MapView
        ref={map}
        style={styles.map}
        customMapStyle={scheme === "dark" ? DARK_MAP_STYLE : []}
        initialRegion={{
          ...state.pickup,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        }}
        toolbarEnabled={false}
      >
        <Polyline
          coordinates={state.route}
          strokeColor={colors.primary}
          strokeWidth={4}
          lineDashPattern={[10, 8]}
        />
        <PlaceMarker
          coordinate={state.pickup}
          kind="pickup"
          label={`Pickup: ${pickup?.label.split(",")[0] ?? "You"}`}
        />
        <PlaceMarker
          coordinate={hospital.coords}
          kind="hospital"
          label={`Hospital: ${hospitalShort}`}
        />
        {!reached && (
          <Marker
            coordinate={state.driverPosition}
            anchor={{ x: 0.5, y: 0.5 }}
            title={driver.vehicleNumber}
          >
            <View style={styles.etaPill}>
              <Asterisk
                size={14}
                color={colors.primaryForeground}
                strokeWidth={3}
              />
              <Text style={styles.etaPillText}>{eta} min</Text>
            </View>
          </Marker>
        )}
      </MapView>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Card style={styles.etaCard}>
          <View style={styles.flex}>
            <Text style={styles.small}>
              {reached
                ? "Arrived at Hospital"
                : "Estimated Arrival at Hospital"}
            </Text>
            <Text style={styles.etaText}>
              {reached
                ? `Reached ${hospitalShort} Hospital`
                : `${eta} min${eta === 1 ? "" : "s"} to ${hospitalShort} Hospital`}
            </Text>
          </View>
          <Text style={styles.kmLeft}>
            {reached ? "0 km" : `${remainingKm.toFixed(1)} km`} left
          </Text>
        </Card>

        <Card style={styles.steps}>
          <Text style={styles.title}>Trip Status</Text>
          {steps.map((s, i) => (
            <View key={s.label} style={styles.stepRow}>
              <View
                style={[
                  styles.stepDot,
                  s.state === "done" && styles.stepDone,
                  s.state === "now" && styles.stepNow,
                ]}
              >
                {s.state === "done" ? (
                  <Check
                    size={12}
                    color={colors.primaryForeground}
                    strokeWidth={3}
                  />
                ) : (
                  <Text
                    style={[
                      styles.stepNum,
                      s.state === "now" && styles.stepNumNow,
                    ]}
                  >
                    {i + 1}
                  </Text>
                )}
              </View>
              <Text
                style={[styles.stepLabel, s.state === "now" && styles.nowText]}
              >
                {s.label}
              </Text>
              <Text
                style={[styles.stepTime, s.state === "now" && styles.nowText]}
              >
                {s.time}
              </Text>
            </View>
          ))}
        </Card>

        <View style={styles.row}>
          <Button
            label="Call Driver"
            variant="secondary"
            icon={<Phone size={18} color={colors.foreground} />}
            onPress={() => Linking.openURL(`tel:${driver.driverPhone}`)}
            style={styles.flex}
          />
          <Button
            label="Emergency SOS"
            variant="soft"
            icon={<Siren size={18} color={colors.primary} />}
            onPress={callSos}
            style={styles.flex}
          />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button
          label="Complete Trip & View Receipt"
          onPress={complete}
          disabled={!reached}
        />
        {!reached && (
          <Text style={[styles.small, styles.center]}>
            Available once you reach the hospital.
          </Text>
        )}
      </View>
    </SafeAreaView>
  )
}

/** Pickup (green) or hospital (red) dot with a label chip above it. */
function PlaceMarker({
  coordinate,
  kind,
  label,
}: {
  coordinate: LatLng
  kind: "pickup" | "hospital"
  label: string
}) {
  const styles = useStyles()
  // Android needs a few frames to draw a custom marker, then freeze it.
  const [track, setTrack] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setTrack(false), 600)
    return () => clearTimeout(t)
  }, [])
  const pickup = kind === "pickup"
  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: 0.85 }}
      tracksViewChanges={track}
      title={label}
    >
      <View style={styles.place}>
        <View style={styles.chip}>
          <Text
            style={[styles.chipText, pickup ? styles.chipFrom : styles.chipTo]}
          >
            {label}
          </Text>
        </View>
        <View
          style={[styles.placeDot, pickup ? styles.dotFrom : styles.dotTo]}
        />
      </View>
    </Marker>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8 },
  center: { textAlign: "center" },
  emptyWrap: { flex: 1, justifyContent: "center", padding: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.inverse,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.inverseForeground,
  },
  headerSub: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.inverseForeground,
    opacity: 0.8,
  },
  live: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveText: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.primaryForeground,
  },
  map: { height: "34%" },
  content: { padding: 16, gap: 12 },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  small: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  etaCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  etaText: {
    fontFamily: fonts.titleSemi,
    fontSize: 20,
    color: colors.primary,
    marginTop: 2,
  },
  kmLeft: { fontFamily: fonts.mono, fontSize: 13, color: colors.foreground },
  steps: { gap: 12 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDone: { backgroundColor: colors.successSolid, borderWidth: 0 },
  stepNow: { backgroundColor: colors.primary, borderWidth: 0 },
  stepNum: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    color: colors.foreground,
  },
  stepNumNow: { color: colors.primaryForeground },
  stepLabel: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.foreground,
  },
  stepTime: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  nowText: { fontFamily: fonts.bodySemi, color: colors.primary },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  etaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.card,
  },
  etaPillText: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.primaryForeground,
  },
  place: { alignItems: "center", gap: 4 },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 11 },
  chipFrom: { color: colors.successText },
  chipTo: { color: colors.primary },
  placeDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.card,
  },
  dotFrom: { backgroundColor: colors.success },
  dotTo: { backgroundColor: colors.primary },
}))
