import Constants, { ExecutionEnvironment } from "expo-constants"
import { LocateFixed } from "lucide-react-native"
import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from "react"
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import MapView, { type EdgePadding, Polyline } from "react-native-maps"

import { PressableArea } from "@/components/ui"
import type { LatLng } from "@/features/maps/geo"
import { mapStyleFor } from "@/features/maps/map-style"
import {
  DropMarker,
  PickupMarker,
  VehicleMarker,
} from "@/features/maps/map-markers"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export type RouteVehicle = {
  position: LatLng
  heading: number
  /** Road already driven (drawn grey). */
  done?: LatLng[]
  /** Road still ahead (drawn dark). */
  ahead?: LatLng[]
  title?: string
}

type Props = {
  pickup?: LatLng | null
  drop?: LatLng | null
  pickupLabel?: string
  dropLabel?: string
  /** Full road route (shortest path from the router). */
  route?: LatLng[] | null
  /** Live ambulance moving along the route. */
  vehicle?: RouteVehicle | null
  /** Space covered by overlays (top bar, bottom sheet), so the route is never hidden. */
  padding?: EdgePadding
  /** Keep the camera on the vehicle while it moves (tracking screens). */
  followVehicle?: boolean
  showUserLocation?: boolean
  /** Static preview inside a card (no gestures, no recenter button). */
  preview?: boolean
  /** Extra markers (idle ambulances on the home map). */
  children?: ReactNode
  style?: StyleProp<ViewStyle>
}

const DEFAULT_PADDING: EdgePadding = { top: 80, right: 48, bottom: 80, left: 48 }

/**
 * An installed Android app needs its own Google Maps key: without one, opening
 * a map closes the app. Expo Go brings its own key and iOS uses Apple Maps.
 * After adding the key (`react-native-maps` plugin, `androidGoogleMapsApiKey`),
 * set `extra.androidMapsKeySet` to true in app.json.
 */
const MAPS_AVAILABLE =
  Platform.OS !== "android" ||
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  Constants.expoConfig?.extra?.androidMapsKeySet === true

/** The route map, or a plain note where this build cannot show maps. */
export function RouteMap(props: Props) {
  const styles = useStyles()
  if (MAPS_AVAILABLE) return <LiveRouteMap {...props} />
  return (
    <View style={[styles.flex, styles.unavailable, props.style]}>
      <Text style={styles.unavailableText}>
        The map is not available in this test version.
      </Text>
    </View>
  )
}

/**
 * Professional route map (Google / Uber / Ola style): road-following shortest
 * route with a white outline, green pickup dot, dark drop square, and a
 * top-down ambulance that turns with the road. Light and dark map styles
 * follow the app theme.
 */
function LiveRouteMap({
  pickup,
  drop,
  pickupLabel,
  dropLabel,
  route,
  vehicle,
  padding = DEFAULT_PADDING,
  followVehicle,
  showUserLocation,
  preview,
  children,
  style,
}: Props) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const map = useRef<ComponentRef<typeof MapView>>(null)

  const points: LatLng[] = route?.length
    ? route
    : ([pickup, drop, vehicle?.position].filter(Boolean) as LatLng[])

  const fit = useCallback(() => {
    if (points.length === 0) return
    if (points.length === 1) {
      map.current?.animateCamera({ center: points[0]!, zoom: 15 }, { duration: 400 })
      return
    }
    map.current?.fitToCoordinates(points, {
      edgePadding: padding,
      animated: !preview,
    })
  }, [points, padding, preview])

  // Re-fit when the route itself changes (first point, last point and length).
  const routeKey = points.length
    ? `${points.length}:${points[0]!.latitude}:${points[points.length - 1]!.longitude}`
    : ""
  useEffect(() => {
    const t = setTimeout(fit, 250)
    return () => clearTimeout(t)
  }, [routeKey])

  // Follow the moving ambulance on tracking screens.
  const vLat = vehicle?.position.latitude
  const vLng = vehicle?.position.longitude
  useEffect(() => {
    if (!followVehicle || vLat === undefined || vLng === undefined) return
    map.current?.animateCamera(
      { center: { latitude: vLat, longitude: vLng } },
      { duration: 900 }
    )
  }, [followVehicle, vLat, vLng])

  const start = points[0]
  const ahead = vehicle?.ahead ?? route ?? []
  const done = vehicle?.done ?? []

  return (
    <View style={[styles.flex, style]}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyleFor(scheme)}
        initialRegion={
          start
            ? { ...start, latitudeDelta: 0.06, longitudeDelta: 0.06 }
            : undefined
        }
        showsUserLocation={showUserLocation}
        showsMyLocationButton={false}
        showsCompass={false}
        showsTraffic={false}
        showsBuildings={false}
        showsIndoors={false}
        showsPointsOfInterests={false}
        toolbarEnabled={false}
        scrollEnabled={!preview}
        zoomEnabled={!preview}
        rotateEnabled={false}
        pitchEnabled={false}
        onMapReady={fit}
        mapPadding={preview ? undefined : { top: 0, right: 0, bottom: 0, left: 0 }}
      >
        {done.length > 1 && (
          <Polyline
            coordinates={done}
            strokeColor={colors.mapRouteTravelled}
            strokeWidth={6}
            lineCap="round"
            lineJoin="round"
            zIndex={1}
          />
        )}
        {ahead.length > 1 && (
          <>
            {/* outline first, then the line on top (Google Maps look) */}
            <Polyline
              coordinates={ahead}
              strokeColor={colors.mapRouteCasing}
              strokeWidth={9}
              lineCap="round"
              lineJoin="round"
              zIndex={2}
            />
            <Polyline
              coordinates={ahead}
              strokeColor={colors.mapRoute}
              strokeWidth={5}
              lineCap="round"
              lineJoin="round"
              zIndex={3}
            />
          </>
        )}
        {pickup && <PickupMarker position={pickup} label={pickupLabel} />}
        {drop && <DropMarker position={drop} label={dropLabel} />}
        {vehicle && (
          <VehicleMarker
            position={vehicle.position}
            heading={vehicle.heading}
            title={vehicle.title}
          />
        )}
        {children}
      </MapView>

      {!preview && points.length > 0 && (
        <PressableArea
          onPress={fit}
          style={[styles.recenter, { bottom: (padding.bottom ?? 0) + 12 }]}
          accessibilityRole="button"
          accessibilityLabel="Show the whole route"
          hitSlop={6}
        >
          <LocateFixed size={20} color={colors.foreground} />
        </PressableArea>
      )}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1, overflow: "hidden" },
  unavailable: {
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.background,
  },
  unavailableText: {
    fontFamily: fonts.body,
    fontSize: 13,
    textAlign: "center",
    color: colors.mutedForeground,
  },
  recenter: {
    position: "absolute",
    right: 16,
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
}))
