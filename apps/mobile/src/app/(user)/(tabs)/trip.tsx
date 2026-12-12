import { router } from "expo-router"
import { Ambulance, MapPin, Route } from "lucide-react-native"
import { type ComponentRef, useEffect, useRef } from "react"
import { Alert, ScrollView, Text, View } from "react-native"
import MapView, { Marker, Polyline } from "react-native-maps"
import { SafeAreaView } from "react-native-safe-area-context"

import { ScreenContainer, TabHeader } from "@/components/common"
import { Button, Card } from "@/components/ui"
import { AmbulanceMarker } from "@/features/ambulance/ambulance-marker"
import { DARK_MAP_STYLE } from "@/features/ambulance/map-style"
import {
  EnRoute,
  NoRider,
  Searching,
  Trip,
} from "@/features/ambulance/booking-panel"
import { useTrip } from "@/features/ambulance/trip-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Mock history until bookings come from the backend. */
const PAST_TRIPS = [
  {
    id: "BK-1042",
    date: "02 Dec, 11:40 PM",
    to: "VNMC Hospital",
    vehicle: "MH29 AB 1237",
    status: "Completed",
  },
  {
    id: "BK-0987",
    date: "18 Nov, 07:15 AM",
    to: "Criticare Hospital",
    vehicle: "MH29 AB 1311",
    status: "Completed",
  },
]

/** Live Trip tab: the active request/trip on a map, or an empty state + history. */
export default function LiveTripScreen() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { state, pickup, request, cancel, reset } = useTrip()
  const map = useRef<ComponentRef<typeof MapView>>(null)

  const onTrip =
    state.status === "accepted" || state.status === "arrived_at_pickup"
  const driverPosition = onTrip ? state.driverPosition : null
  const driverId = onTrip ? state.driver.id : null

  useEffect(() => {
    if (!driverId || !pickup || !driverPosition) return
    map.current?.fitToCoordinates([driverPosition, pickup.coords], {
      edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
      animated: true,
    })
    // Fit once per assigned driver.
  }, [driverId])

  const confirmCancel = () =>
    Alert.alert("Cancel this request?", "The driver will be informed.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel Request", style: "destructive", onPress: cancel },
    ])

  if (state.status === "idle" || !pickup) {
    return (
      <ScreenContainer inTabs>
        <TabHeader
          title="Live Trip"
          subtitle="Track your ambulance here once you book one."
        />
        <Card style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Route size={28} color={colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>No active trip</Text>
          <Text style={styles.muted}>
            Request an ambulance and it goes straight to the nearest free
            driver.
          </Text>
          <Button
            label="Book Ambulance"
            onPress={() => router.navigate("/home")}
            icon={<Ambulance size={18} color={colors.primaryForeground} />}
            style={styles.stretch}
          />
        </Card>

        <View style={styles.group}>
          <Text style={styles.section}>Recent trips</Text>
          {PAST_TRIPS.map((t) => (
            <Card key={t.id} style={styles.past}>
              <View style={styles.flex}>
                <Text style={styles.pastTitle}>{t.to}</Text>
                <Text style={styles.small}>
                  {t.date} · {t.vehicle}
                </Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.status}>{t.status}</Text>
                <Text style={styles.small}>{t.id}</Text>
              </View>
            </Card>
          ))}
        </View>
      </ScreenContainer>
    )
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <TabHeader title="Live Trip" />
        <View style={styles.pickup}>
          <MapPin size={14} color={colors.primary} />
          <Text style={styles.small} numberOfLines={1}>
            Pickup: {pickup.label}
          </Text>
        </View>
      </View>

      <MapView
        ref={map}
        style={styles.map}
        customMapStyle={scheme === "dark" ? DARK_MAP_STYLE : []}
        initialRegion={{
          ...pickup.coords,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        }}
        showsUserLocation={pickup.live}
        toolbarEnabled={false}
      >
        {!pickup.live && (
          <Marker
            coordinate={pickup.coords}
            title="Pickup"
            pinColor={colors.primary}
          />
        )}
        {onTrip && (
          <>
            <AmbulanceMarker
              ambulance={state.driver}
              position={state.driverPosition}
              highlighted
            />
            <Polyline
              coordinates={[state.driverPosition, pickup.coords]}
              strokeColor={colors.primary}
              strokeWidth={4}
              lineDashPattern={[8, 6]}
            />
          </>
        )}
      </MapView>

      <ScrollView
        style={styles.panel}
        contentContainerStyle={styles.panelContent}
        showsVerticalScrollIndicator={false}
      >
        {(state.status === "requested" || state.status === "offering") && (
          <Searching state={state} onCancel={confirmCancel} />
        )}
        {onTrip && (
          <Trip state={state} onCancel={confirmCancel} onDone={reset} />
        )}
        {state.status === "in_progress" && <EnRoute state={state} />}
        {state.status === "no_rider_available" && (
          <NoRider onRetry={request} onClose={reset} />
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  stretch: { alignSelf: "stretch" },
  group: { gap: 10 },
  header: { paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  pickup: { flexDirection: "row", alignItems: "center", gap: 6 },
  map: { height: "38%" },
  panel: {
    flex: 1,
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    marginTop: -16,
  },
  panelContent: { padding: 16 },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
    textAlign: "center",
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  empty: { alignItems: "center", paddingVertical: 24 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontFamily: fonts.title,
    fontSize: 20,
    color: colors.foreground,
  },
  section: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  past: { flexDirection: "row", alignItems: "center", gap: 12 },
  pastTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  right: { alignItems: "flex-end", gap: 2 },
  status: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.success },
}))
