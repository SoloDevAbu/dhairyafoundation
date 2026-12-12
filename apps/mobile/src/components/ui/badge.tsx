import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/** Small pill label. `success` = green (accepted / done). */
export function Badge({
  label,
  tone = "primary",
}: {
  label: string
  tone?: "primary" | "success"
}) {
  const styles = useStyles()
  const success = tone === "success"
  return (
    <View style={[styles.badge, success && styles.successBadge]}>
      <Text style={[styles.text, success && styles.successText]}>{label}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.secondary,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  text: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.primary },
  successBadge: { backgroundColor: colors.successSoft },
  successText: { color: colors.successText },
}))
