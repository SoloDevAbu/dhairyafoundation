import type { ReactNode } from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"

import { radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

export function Card({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return <View style={[styles.card, style]}>{children}</View>
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 16,
  },
}))
