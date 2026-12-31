import { useEffect, useState } from "react"
import { Text, View } from "react-native"
import { Marker } from "react-native-maps"
import Svg, { Path, Rect } from "react-native-svg"

import type { LatLng } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Android draws a custom marker view only while `tracksViewChanges` is on.
 * Keep it on for a moment after a change, then freeze it for smooth maps.
 */
function useTrackOnce(...deps: unknown[]) {
  const [track, setTrack] = useState(true)
  useEffect(() => {
    setTrack(true)
    const t = setTimeout(() => setTrack(false), 700)
    return () => clearTimeout(t)
  }, deps)
  return track
}

/** Top-down ambulance (roof view) like the cars in Uber / Ola, pointing north. */
function AmbulanceTopView({ size = 44 }: { size?: number }) {
  const { colors } = useTheme()
  const w = size * 0.55
  return (
    <Svg width={w} height={size} viewBox="0 0 24 44">
      {/* shadow */}
      <Rect x={2.5} y={2.5} width={20} height={40} rx={6} fill="rgba(0,0,0,0.18)" />
      {/* body */}
      <Rect
        x={2}
        y={1.5}
        width={20}
        height={40}
        rx={6}
        fill={colors.mapVehicle}
        stroke={colors.mapRoute}
        strokeOpacity={0.35}
        strokeWidth={1}
      />
      {/* windscreen */}
      <Rect x={4.5} y={7} width={15} height={6} rx={2} fill={colors.mapRoute} opacity={0.75} />
      {/* light bar */}
      <Rect x={5} y={15} width={7} height={2.6} rx={1} fill={colors.primary} />
      <Rect x={12} y={15} width={7} height={2.6} rx={1} fill={colors.warning} />
      {/* red cross on the roof */}
      <Path
        d="M10 22h4v4h4v4h-4v4h-4v-4H6v-4h4z"
        fill={colors.primary}
      />
      {/* side stripes */}
      <Rect x={2} y={37} width={20} height={2} fill={colors.primary} />
    </Svg>
  )
}

/** Moving ambulance: rotates with the road (heading in degrees, 0 = north). */
export function VehicleMarker({
  position,
  heading,
  title,
}: {
  position: LatLng
  heading: number
  title?: string
}) {
  const track = useTrackOnce()
  return (
    <Marker
      coordinate={position}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={heading}
      tracksViewChanges={track}
      title={title}
      zIndex={10}
    >
      <AmbulanceTopView />
    </Marker>
  )
}

/** Small idle ambulance on the home map (not moving, not rotated by route). */
export function IdleVehicleMarker({
  position,
  heading = 0,
}: {
  position: LatLng
  heading?: number
}) {
  const track = useTrackOnce()
  return (
    <Marker
      coordinate={position}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={heading}
      tracksViewChanges={track}
      zIndex={2}
    >
      <AmbulanceTopView size={34} />
    </Marker>
  )
}

/** Pickup: green ring dot with an optional label chip above it. */
export function PickupMarker({
  position,
  label,
}: {
  position: LatLng
  label?: string
}) {
  const styles = useStyles()
  const track = useTrackOnce(label)
  return (
    <Marker
      coordinate={position}
      anchor={{ x: 0.5, y: label ? 0.82 : 0.5 }}
      tracksViewChanges={track}
      zIndex={5}
    >
      <View style={styles.wrap}>
        {label ? (
          <View style={styles.chip}>
            <Text style={styles.chipText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        ) : null}
        <View style={styles.pickupRing}>
          <View style={styles.pickupDot} />
        </View>
      </View>
    </Marker>
  )
}

/** Drop: dark square pin (the hospital / destination). */
export function DropMarker({
  position,
  label,
}: {
  position: LatLng
  label?: string
}) {
  const styles = useStyles()
  const track = useTrackOnce(label)
  return (
    <Marker
      coordinate={position}
      anchor={{ x: 0.5, y: label ? 0.82 : 0.5 }}
      tracksViewChanges={track}
      zIndex={5}
    >
      <View style={styles.wrap}>
        {label ? (
          <View style={styles.chip}>
            <Text style={styles.chipText} numberOfLines={1}>
              {label}
            </Text>
          </View>
        ) : null}
        <View style={styles.dropSquare}>
          <View style={styles.dropInner} />
        </View>
      </View>
    </Marker>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { alignItems: "center", gap: 4 },
  chip: {
    maxWidth: 180,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 3,
  },
  chipText: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.foreground,
  },
  pickupRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  pickupDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.success,
  },
  dropSquare: {
    width: 20,
    height: 20,
    borderRadius: 3,
    backgroundColor: colors.mapRoute,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
  },
  dropInner: {
    width: 7,
    height: 7,
    borderRadius: 1,
    backgroundColor: colors.mapRouteCasing,
  },
}))
