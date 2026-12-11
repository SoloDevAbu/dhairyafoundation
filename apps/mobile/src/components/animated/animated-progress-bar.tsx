import { useEffect } from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"

import { radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

type Props = {
  /** Total time to fill from 0 to 100%. */
  duration: number
  delay?: number
  onComplete?: () => void
  style?: StyleProp<ViewStyle>
}

/** Thin brand bar that fills once. Use for splash / short "preparing" states, not real progress. */
export function AnimatedProgressBar({
  duration,
  delay = 0,
  onComplete,
  style,
}: Props) {
  const styles = useStyles()
  const progress = useSharedValue(0)

  useEffect(() => {
    const t = setTimeout(() => {
      progress.value = withTiming(1, {
        duration,
        easing: Easing.bezier(0.4, 0, 0.2, 1),
      })
    }, delay)
    const done = setTimeout(() => onComplete?.(), delay + duration)
    return () => {
      clearTimeout(t)
      clearTimeout(done)
    }
  }, [progress, duration, delay, onComplete])

  const fill = useAnimatedStyle(() => ({
    transform: [{ scaleX: progress.value }],
  }))

  return (
    <View style={[styles.track, style]} accessibilityRole="progressbar">
      <Animated.View style={[styles.fill, fill]} />
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  track: {
    height: 4,
    width: 150,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    width: "100%",
    transformOrigin: "left",
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
}))
