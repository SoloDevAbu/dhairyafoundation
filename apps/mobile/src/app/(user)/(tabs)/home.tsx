import { LocateFixed, MapPin, Phone } from "lucide-react-native"
import { type ComponentRef, useEffect, useRef } from "react"
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native"
import MapView, { Circle, Marker, Polyline } from "react-native-maps"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

import { callSos, SOS_NUMBER } from "@/components/common"
import { PressableArea } from "@/components/ui"
import { AmbulanceMarker } from "@/features/ambulance/ambulance-marker"
import { DARK_MAP_STYLE } from "@/features/ambulance/map-style"
import {
  EnRoute,
  NoRider,
  Searching,
  Trip,
  RequestPanel,
} from "@/features/ambulance/booking-panel"
import { MATCH_RADIUS_KM } from "@/features/ambulance/geo"
import { useTrip } from "@/features/ambulance/trip-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Ambulance tab: map of nearby ambulances + Uber-style request flow (mock). */
export default function UserHomeScreen() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const map = useRef<ComponentRef<typeof MapView>>(null)
  const insets = useSafeAreaInsets()
  const {
    pickup,
    locating,
    locate,
    fleet,
    nearby,
    state,
    request,
    cancel,
    reset,
  } = useTrip()

  // Keep driver and pickup both in view once a driver is assigned.
  const driverPosition =
    state.status === "accepted" || state.status === "arrived_at_pickup"
      ? state.driverPosition
      : null
  const assignedId =
    state.status === "accepted" || state.status === "arrived_at_pickup"
      ? state.driver.id
      : null
  useEffect(() => {
    if (!assignedId || !pickup || !driverPosition) return
    map.current?.fitToCoordinates([driverPosition, pickup.coords], {
      edgePadding: { top: 140, right: 60, bottom: 460, left: 60 },
      animated: true,
    })
    // Only re-fit when a driver is first assigned.
  }, [assignedId])

  const confirmCancel = () =>
    Alert.alert("Cancel this request?", "The driver will be informed.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel Request", style: "destructive", onPress: cancel },
    ])

  if (!pickup) {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loadingText}>Finding your location…</Text>
      </SafeAreaView>
    )
  }

  const idle = state.status === "idle"
  const visibleFleet = idle ? fleet : fleet.filter((a) => a.id === assignedId)

  return (
    <View style={styles.flex}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        customMapStyle={scheme === "dark" ? DARK_MAP_STYLE : []}
        initialRegion={{
          ...pickup.coords,
          latitudeDelta: 0.09,
          longitudeDelta: 0.09,
        }}
        showsUserLocation={pickup.live}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        mapPadding={{ top: insets.top + 70, right: 0, bottom: 320, left: 0 }}
      >
        {!pickup.live && (
          <Marker
            coordinate={pickup.coords}
            title="Pickup"
            pinColor={colors.primary}
          />
        )}
        {idle && (
          <Circle
            center={pickup.coords}
            radius={MATCH_RADIUS_KM * 1000 * 0.6}
            strokeColor={colors.mapCircleStroke}
            fillColor={colors.mapCircleFill}
          />
        )}
        {visibleFleet.map((a) => (
          <AmbulanceMarker
            key={a.id}
            ambulance={a}
            position={
              a.id === assignedId ? (driverPosition ?? undefined) : undefined
            }
            highlighted={a.id === assignedId}
          />
        ))}
        {driverPosition && (
          <Polyline
            coordinates={[driverPosition, pickup.coords]}
            strokeColor={colors.primary}
            strokeWidth={4}
            lineDashPattern={[8, 6]}
          />
        )}
      </MapView>

      {/* Top: pickup location + SOS */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.pickup}>
          <MapPin size={18} color={colors.primary} />
          <View style={styles.flex}>
            <Text style={styles.pickupLabel}>Pickup</Text>
            <Text style={styles.pickupText} numberOfLines={1}>
              {pickup.label}
            </Text>
          </View>
          <PressableArea
            onPress={locate}
            disabled={locating || !idle}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Refresh my location"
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

      {/* Bottom: booking panel */}
      <View style={[styles.sheet, { paddingBottom: 16 }]}>
        <View style={styles.handle} />
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.sheetContent}
        >
          {state.status === "idle" && (
            <RequestPanel
              available={nearby.available}
              nearestKm={nearby.nearestKm}
              onRequest={request}
            />
          )}
          {(state.status === "requested" || state.status === "offering") && (
            <Searching state={state} onCancel={confirmCancel} />
          )}
          {(state.status === "accepted" ||
            state.status === "arrived_at_pickup") && (
            <Trip state={state} onCancel={confirmCancel} onDone={reset} />
          )}
          {state.status === "in_progress" && <EnRoute state={state} />}
          {state.status === "no_rider_available" && (
            <NoRider onRetry={request} onClose={reset} />
          )}
        </ScrollView>
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: colors.background,
  },
  loadingText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 0,
    flexDirection: "row",
    gap: 8,
  },
  pickup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 56,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 3,
  },
  pickupLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: colors.mutedForeground,
  },
  pickupText: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
  },
  iconBtn: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  sos: {
    minWidth: 56,
    minHeight: 56,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 4,
    elevation: 3,
  },
  sosText: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.primaryForeground,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "62%",
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 8,
    elevation: 12,
  },
  sheetContent: { paddingTop: 8, paddingBottom: 4 },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
}))
