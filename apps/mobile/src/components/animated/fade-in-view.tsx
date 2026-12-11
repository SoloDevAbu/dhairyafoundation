import type { ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated, { FadeIn, FadeInDown, FadeInUp } from "react-native-reanimated"

import { motion } from "@/lib/theme"

type Direction = "up" | "down" | "none"

type Props = {
  children: ReactNode
  /** Position in a list of siblings; each step adds `motion.stagger` ms of delay. */
  index?: number
  delay?: number
  direction?: Direction
  style?: StyleProp<ViewStyle>
}

const presets = { up: FadeInDown, down: FadeInUp, none: FadeIn }

/** Fades and slides children in when they mount. Use for screen sections, cards and list items. */
export function FadeInView({
  children,
  index = 0,
  delay = 0,
  direction = "up",
  style,
}: Props) {
  const entering = presets[direction]
    .duration(motion.slow)
    .delay(delay + index * motion.stagger)
    .springify()
    .damping(motion.spring.damping)

  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  )
}
