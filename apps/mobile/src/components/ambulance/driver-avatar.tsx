import { Image } from "expo-image"
import { BadgeCheck } from "lucide-react-native"
import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Approved driver portrait, or initials when there is no photo.
 * A green tick marks an NGO-verified driver.
 */
export function DriverAvatar({
  name,
  photoUrl,
  verified,
  size = 52,
}: {
  name: string
  /** Short-lived signed URL. */
  photoUrl?: string | null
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
        {photoUrl ? (
          <Image
            source={{ uri: photoUrl }}
            style={styles.photo}
            contentFit="cover"
            accessibilityLabel={`Photo of ${name}`}
          />
        ) : (
          <Text style={[styles.initials, { fontSize: size * 0.36 }]}>
            {initialsOf(name)}
          </Text>
        )}
      </View>
      {verified ? (
        <View style={styles.tick} accessibilityLabel="Verified driver">
          <BadgeCheck size={size * 0.34} color={colors.card} fill={colors.success} />
        </View>
      ) : null}
    </View>
  )
}

const initialsOf = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("")

const useStyles = makeStyles((colors) => ({
  circle: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  photo: { width: "100%", height: "100%" },
  initials: { fontFamily: fonts.titleSemi, color: colors.foreground },
  tick: {
    position: "absolute",
    right: -2,
    bottom: -2,
    borderRadius: radius.full,
    backgroundColor: colors.card,
  },
}))
