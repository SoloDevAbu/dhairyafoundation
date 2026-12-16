import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

type Tone = "primary" | "success" | "neutral" | "destructive"

/** Small pill label. `success` = green (accepted / done), `neutral` = waiting, `destructive` = rejected. */
export function Badge({
  label,
  tone = "primary",
}: {
  label: string
  tone?: Tone
}) {
  const styles = useStyles()
  return (
    <View style={[styles.badge, styles[`${tone}Badge`]]}>
      <Text style={[styles.text, styles[`${tone}Text`]]}>{label}</Text>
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
  primaryBadge: {},
  primaryText: {},
  successBadge: { backgroundColor: colors.successSoft },
  successText: { color: colors.successText },
  neutralBadge: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  neutralText: { color: colors.mutedForeground },
  destructiveBadge: {},
  destructiveText: { color: colors.destructive },
}))
