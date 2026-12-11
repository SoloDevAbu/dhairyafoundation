import type { ReactNode } from "react"
import {
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native"

type Props = Omit<PressableProps, "style" | "children"> & {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Plain tappable area: standard pressed dim, no motion. Use for every tappable control. */
export function PressableArea({ children, style, disabled, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressed && { opacity: 0.7 },
        disabled && { opacity: 0.5 },
      ]}
    >
      {children}
    </Pressable>
  )
}
