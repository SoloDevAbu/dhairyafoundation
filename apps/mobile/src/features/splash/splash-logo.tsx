import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import Svg, { Path, Rect } from "react-native-svg"

import { useTheme } from "@/lib/theme-provider"

import { type Flight, useFlightStyle } from "./flight"
import { CROSS_H, CROSS_V, DROP_PATH, LOGO_VIEWBOX, T, TILE } from "./timeline"

const FLY = { duration: T.pieceFly, dampingRatio: 0.78 } as const

/**
 * The app logo (red tile, white drop, red cross) split into four layers that
 * fly in from the corners on curved paths and lock together in the centre,
 * then a shockwave ring and a heartbeat when it is complete.
 */
export function SplashLogo({
  size,
  width,
  height,
  reduced,
}: {
  size: number
  width: number
  height: number
  reduced: boolean
}) {
  const { colors } = useTheme()
  const tile = useSharedValue(reduced ? 1 : 0)
  const drop = useSharedValue(reduced ? 1 : 0)
  const crossV = useSharedValue(reduced ? 1 : 0)
  const crossH = useSharedValue(reduced ? 1 : 0)
  const tilt = useSharedValue(reduced ? 0 : 62)
  const beat = useSharedValue(1)
  const wave = useSharedValue(0)
  const shadow = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) return
    const [t0, t1, t2, t3] = T.pieces
    tile.value = withDelay(t0, withSpring(1, FLY))
    tilt.value = withDelay(
      t0,
      withSpring(0, { duration: T.pieceFly + 120, dampingRatio: 0.9 })
    )
    drop.value = withDelay(t1, withSpring(1, FLY))
    crossV.value = withDelay(t2, withSpring(1, FLY))
    crossH.value = withDelay(t3, withSpring(1, FLY))
    shadow.value = withDelay(T.merge - 200, withTiming(1, { duration: 400 }))
    // Logo complete: shockwave + two-beat heartbeat.
    wave.value = withDelay(
      T.merge,
      withTiming(1, { duration: 750, easing: Easing.out(Easing.cubic) })
    )
    beat.value = withDelay(
      T.merge,
      withSequence(
        withTiming(1.09, { duration: 130, easing: Easing.out(Easing.quad) }),
        withTiming(0.98, { duration: 120 }),
        withTiming(1.05, { duration: 130 }),
        withSpring(1, { duration: 380, dampingRatio: 0.7 })
      )
    )
  }, [reduced, tile, tilt, drop, crossV, crossH, beat, wave, shadow])

  // Start points scale with the screen so every phone gets the same choreography.
  const w = width / 2
  const h = height / 2
  const flights: Record<"tile" | "drop" | "crossV" | "crossH", Flight> = {
    tile: {
      x: -w * 0.9,
      y: h * 0.85,
      cx: -w * 0.7,
      cy: -h * 0.05,
      rotate: -28,
      scale: 0.35,
    },
    drop: {
      x: w * 1.05,
      y: -h * 0.8,
      cx: w * 0.15,
      cy: -h * 0.75,
      rotate: 140,
      scale: 0.4,
    },
    crossV: {
      x: w * 0.95,
      y: h * 0.9,
      cx: w * 0.9,
      cy: h * 0.1,
      rotate: -200,
      scale: 0.3,
    },
    crossH: {
      x: -w * 1.05,
      y: -h * 0.7,
      cx: -w * 0.1,
      cy: -h * 0.9,
      rotate: 160,
      scale: 0.3,
    },
  }

  const tileStyle = useFlightStyle(tile, flights.tile)
  const tiltStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 700 }, { rotateX: `${tilt.value}deg` }],
  }))
  const dropStyle = useFlightStyle(drop, flights.drop)
  const crossVStyle = useFlightStyle(crossV, flights.crossV)
  const crossHStyle = useFlightStyle(crossH, flights.crossH)
  const beatStyle = useAnimatedStyle(() => ({
    transform: [{ scale: beat.value }],
  }))
  const waveStyle = useAnimatedStyle(() => ({
    opacity: wave.value === 0 ? 0 : 0.5 * (1 - wave.value),
    transform: [{ scale: 1 + wave.value * 1.5 }],
  }))
  const shadowStyle = useAnimatedStyle(() => ({ opacity: shadow.value * 0.35 }))

  const radius = (size * TILE.r) / TILE.size
  const layer = { width: size, height: size }

  return (
    <View
      style={layer}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Dhairya Helpline logo"
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radius, borderWidth: 2, borderColor: colors.primary },
          waveStyle,
        ]}
      />
      <Animated.View style={[layer, beatStyle]}>
        {/* Soft depth shadow under the finished tile. */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius,
              backgroundColor: colors.primary,
              transform: [{ translateY: size * 0.06 }, { scale: 0.92 }],
            },
            shadowStyle,
          ]}
        />
        <Animated.View style={[StyleSheet.absoluteFill, tileStyle]}>
          <Animated.View style={[StyleSheet.absoluteFill, tiltStyle]}>
            <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
              <Rect
                x={TILE.x}
                y={TILE.y}
                width={TILE.size}
                height={TILE.size}
                rx={TILE.r}
                fill={colors.primary}
              />
            </Svg>
          </Animated.View>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, dropStyle]}>
          <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
            <Path d={DROP_PATH} fill={colors.primaryForeground} />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, crossVStyle]}>
          <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
            <Rect
              x={CROSS_V.x}
              y={CROSS_V.y}
              width={CROSS_V.w}
              height={CROSS_V.h}
              rx={CROSS_V.r}
              fill={colors.primary}
            />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, crossHStyle]}>
          <Svg width={size} height={size} viewBox={LOGO_VIEWBOX}>
            <Rect
              x={CROSS_H.x}
              y={CROSS_H.y}
              width={CROSS_H.w}
              height={CROSS_H.h}
              rx={CROSS_H.r}
              fill={colors.primary}
            />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  )
}
