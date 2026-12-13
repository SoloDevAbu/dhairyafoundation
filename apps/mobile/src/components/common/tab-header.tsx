import type { ReactNode } from "react"
import { Text, View } from "react-native"

import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/** Title block at the top of a tab screen (tabs have no back button). */
export function TabHeader({
  title,
  subtitle,
  right,
}: {
  title: string
  subtitle?: string
  right?: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.title, fontSize: 26, color: colors.foreground },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
}))
