import { BadgeCheck } from "lucide-react-native"
import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Approved driver portrait (initials until display photos are served).
 * A green tick marks an NGO-verified driver.
 */
export function DriverAvatar({
  initials,
  verified,
  size = 52,
}: {
  initials: string
  verified?: boolean
  size?: number
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: size / 2 },
        ]}
      >
        <Text style={[styles.initials, { fontSize: size * 0.36 }]}>
          {initials}
        </Text>
      </View>
      {verified ? (
        <View style={styles.tick} accessibilityLabel="Verified driver">
          <BadgeCheck size={size * 0.34} color={colors.card} fill={colors.success} />
        </View>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  circle: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  initials: { fontFamily: fonts.titleSemi, color: colors.foreground },
  tick: {
    position: "absolute",
    right: -2,
    bottom: -2,
    borderRadius: radius.full,
    backgroundColor: colors.card,
  },
}))
