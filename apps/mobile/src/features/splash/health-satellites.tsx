import {
  Activity,
  Ambulance,
  Droplet,
  Heart,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  useSharedValue,
  withDelay,
  withSpring,
} from "react-native-reanimated"

import { useTheme } from "@/lib/theme-provider"

import { type Flight, useFlightStyle } from "./flight"
import { T } from "./timeline"

const CHIP = 44

/**
 * Ambulance, blood drop, heartbeat and heart chips sweep in on arcs and are
 * absorbed into the logo just before it locks.
 */
export function HealthSatellites({
  width,
  height,
}: {
  width: number
  height: number
}) {
  const w = width / 2
  const h = height / 2
  const items: { Icon: LucideIcon; delay: number; f: Flight }[] = [
    {
      Icon: Ambulance,
      delay: 0,
      f: {
        x: -w * 0.75,
        y: -h * 0.35,
        cx: -w * 0.2,
        cy: -h * 0.6,
        rotate: -30,
        scale: 1,
        endScale: 0.2,
      },
    },
    {
      Icon: Droplet,
      delay: 70,
      f: {
        x: w * 0.78,
        y: -h * 0.2,
        cx: w * 0.55,
        cy: -h * 0.55,
        rotate: 30,
        scale: 1,
        endScale: 0.2,
      },
    },
    {
      Icon: Activity,
      delay: 130,
      f: {
        x: w * 0.7,
        y: h * 0.45,
        cx: w * 0.15,
        cy: h * 0.6,
        rotate: 25,
        scale: 1,
        endScale: 0.2,
      },
    },
    {
      Icon: Heart,
      delay: 190,
      f: {
        x: -w * 0.72,
        y: h * 0.3,
        cx: -w * 0.6,
        cy: h * 0.55,
        rotate: -25,
        scale: 1,
        endScale: 0.2,
      },
    },
  ]
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
      {items.map((it) => (
        <Satellite key={it.delay} {...it} />
      ))}
    </View>
  )
}

function Satellite({
  Icon,
  delay,
  f,
}: {
  Icon: LucideIcon
  delay: number
  f: Flight
}) {
  const { colors } = useTheme()
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = withDelay(
      T.satellites + delay,
      withSpring(1, { duration: T.satelliteFly, dampingRatio: 1 })
    )
  }, [p, delay])
  const style = useFlightStyle(p, f, "through")
  return (
    <Animated.View
      style={[
        styles.chip,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          shadowColor: colors.primary,
        },
        style,
      ]}
    >
      <Icon size={22} color={colors.primary} strokeWidth={2.2} />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  chip: {
    position: "absolute",
    width: CHIP,
    height: CHIP,
    borderRadius: CHIP / 2,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
})
