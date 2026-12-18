import { useEffect, useMemo } from "react"
import { StyleSheet } from "react-native"
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

import { useTheme } from "@/lib/theme-provider"

import { T } from "./timeline"

const AnimatedPath = Animated.createAnimatedComponent(Path)
const H = 120
const MID = H / 2

/** One heartbeat trace (flat · P wave · QRS spike · T wave · flat) across the screen. */
function ecgPath(w: number) {
  const a = w * 0.3
  const q = w * 0.44
  const t = w * 0.62
  return [
    `M0 ${MID}`,
    `L${a} ${MID}`,
    `q8 -9 16 0`,
    `L${q} ${MID}`,
    `l6 8 l9 -50 l10 64 l7 -22`,
    `L${t} ${MID}`,
    `q11 -14 22 0`,
    `L${w} ${MID}`,
  ].join(" ")
}

/** The ECG line draws itself left to right, then fades before the logo locks. */
export function EcgLine({ width }: { width: number }) {
  const { colors } = useTheme()
  const d = useMemo(() => ecgPath(width), [width])
  // Longer than the real path so the dash always covers it.
  const length = width + 260
  const draw = useSharedValue(0)
  const fade = useSharedValue(1)

  useEffect(() => {
    draw.value = withDelay(
      T.ecgStart,
      withTiming(1, { duration: T.ecgDraw, easing: Easing.inOut(Easing.cubic) })
    )
    fade.value = withDelay(T.ecgFadeAt, withTiming(0, { duration: 380 }))
  }, [draw, fade])

  const props = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - draw.value),
  }))
  const style = useAnimatedStyle(() => ({ opacity: fade.value }))

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.center, style]}
    >
      <Svg width={width} height={H}>
        <AnimatedPath
          d={d}
          stroke={colors.primary}
          strokeOpacity={0.18}
          strokeWidth={7}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          strokeDasharray={[length, length]}
          animatedProps={props}
        />
        <AnimatedPath
          d={d}
          stroke={colors.primary}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          strokeDasharray={[length, length]}
          animatedProps={props}
        />
      </Svg>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
})
