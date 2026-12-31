import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg"

import { useTheme } from "@/lib/theme-provider"

import { T } from "./timeline"

/** Fixed particle layout (x, y as screen fractions), so every launch looks the same. */
const PARTICLES = [
  { x: 0.12, y: 0.22, s: 4, d: 0 },
  { x: 0.82, y: 0.18, s: 3, d: 0.15 },
  { x: 0.28, y: 0.72, s: 5, d: 0.3 },
  { x: 0.7, y: 0.78, s: 4, d: 0.05 },
  { x: 0.9, y: 0.5, s: 3, d: 0.4 },
  { x: 0.08, y: 0.55, s: 3, d: 0.25 },
  { x: 0.55, y: 0.12, s: 3, d: 0.35 },
  { x: 0.4, y: 0.88, s: 4, d: 0.1 },
  { x: 0.64, y: 0.34, s: 2, d: 0.45 },
  { x: 0.2, y: 0.4, s: 2, d: 0.2 },
] as const

const DRIFT = 46

/** Soft red radial glow + a few slow particles; the glow flares when the logo locks. */
export function SplashBackdrop({
  width,
  height,
  reduced,
}: {
  width: number
  height: number
  reduced: boolean
}) {
  const { colors } = useTheme()
  const glow = useSharedValue(reduced ? 1 : 0)
  const flare = useSharedValue(0)
  const clock = useSharedValue(0)

  useEffect(() => {
    if (reduced) return
    glow.value = withDelay(
      T.glowIn,
      withTiming(1, { duration: 600, easing: Easing.out(Easing.quad) })
    )
    flare.value = withDelay(
      T.merge,
      withSequence(
        withTiming(1, { duration: 180 }),
        withTiming(0, { duration: 700, easing: Easing.out(Easing.cubic) })
      )
    )
    clock.value = withTiming(1, { duration: T.done, easing: Easing.linear })
  }, [reduced, glow, flare, clock])

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.value * (0.75 + 0.25 * flare.value),
    transform: [{ scale: 0.9 + 0.1 * glow.value + 0.12 * flare.value }],
  }))

  const r = Math.max(width, height) * 0.55

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
        <Svg width={width} height={height}>
          <Defs>
            <RadialGradient id="splash-glow" cx="50%" cy="46%" r="50%">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={0.16} />
              <Stop
                offset="0.55"
                stopColor={colors.primary}
                stopOpacity={0.05}
              />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle
            cx={width / 2}
            cy={height * 0.46}
            r={r}
            fill="url(#splash-glow)"
          />
        </Svg>
      </Animated.View>
      {!reduced &&
        PARTICLES.map((p, i) => (
          <Particle
            key={i}
            clock={clock}
            left={p.x * width}
            top={p.y * height}
            size={p.s}
            phase={p.d}
            color={colors.primary}
          />
        ))}
    </View>
  )
}

function Particle({
  clock,
  left,
  top,
  size,
  phase,
  color,
}: {
  clock: SharedValue<number>
  left: number
  top: number
  size: number
  phase: number
  color: string
}) {
  const style = useAnimatedStyle(() => {
    const t = (clock.value + phase) % 1
    // Fade in, drift up, fade out: a gentle "rising" field.
    const opacity = t < 0.2 ? t / 0.2 : t > 0.8 ? (1 - t) / 0.2 : 1
    return {
      opacity: opacity * 0.35,
      transform: [{ translateY: -DRIFT * t }],
    }
  })
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left,
          top,
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
        },
        style,
      ]}
    />
  )
}
