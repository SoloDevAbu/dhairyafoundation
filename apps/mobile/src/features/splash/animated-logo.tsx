import { Asterisk } from "lucide-react-native"
import { useEffect } from "react"
import { View } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated"

import { motion, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const SIZE = 84
const HALO = 112

/**
 * Brand mark intro:
 * 1. tile springs in from small, 2. asterisk spins into place,
 * 3. soft halo keeps "breathing" like a heartbeat while the app loads.
 */
export function AnimatedLogo() {
  const styles = useStyles()
  const { colors } = useTheme()
  const tileScale = useSharedValue(0.4)
  const tileOpacity = useSharedValue(0)
  const iconRotate = useSharedValue(-180)
  const iconScale = useSharedValue(0)
  const halo = useSharedValue(0.85)
  const haloOpacity = useSharedValue(0)

  useEffect(() => {
    tileOpacity.value = withTiming(1, { duration: motion.base })
    tileScale.value = withSpring(1, { damping: 12, stiffness: 160, mass: 0.7 })
    iconScale.value = withDelay(180, withSpring(1, motion.spring))
    iconRotate.value = withDelay(
      180,
      withTiming(0, { duration: 650, easing: Easing.out(Easing.cubic) })
    )
    haloOpacity.value = withDelay(400, withTiming(1, { duration: motion.slow }))
    // Heartbeat: two quick beats, then rest.
    halo.value = withDelay(
      500,
      withRepeat(
        withSequence(
          withTiming(1.06, { duration: 160 }),
          withTiming(0.98, { duration: 140 }),
          withTiming(1.08, { duration: 180 }),
          withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) })
        ),
        -1
      )
    )
  }, [tileScale, tileOpacity, iconRotate, iconScale, halo, haloOpacity])

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: halo.value }],
  }))
  const tileStyle = useAnimatedStyle(() => ({
    opacity: tileOpacity.value,
    transform: [{ scale: tileScale.value }],
  }))
  const iconStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${iconRotate.value}deg` },
      { scale: iconScale.value },
    ],
  }))

  return (
    <View
      style={styles.wrap}
      accessibilityRole="image"
      accessibilityLabel="Dhairya Foundation logo"
    >
      <Animated.View style={[styles.halo, haloStyle]} />
      <Animated.View style={[styles.tile, tileStyle]}>
        <Animated.View style={iconStyle}>
          <Asterisk
            size={40}
            color={colors.primaryForeground}
            strokeWidth={3}
          />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: {
    width: HALO,
    height: HALO,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: HALO,
    height: HALO,
    borderRadius: radius.lg + 12,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tile: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
}))
