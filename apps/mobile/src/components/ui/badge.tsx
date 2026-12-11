import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

export function Badge({ label }: { label: string }) {
  const styles = useStyles()
  return (
    <View style={styles.badge}>
      <Text style={styles.text}>{label}</Text>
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
}))
