import { Image } from "expo-image"
import { Text, View } from "react-native"

import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/** Round profile photo, or initials when there is no photo. */
export function Avatar({
  name,
  uri,
  size = 44,
}: {
  name: string
  uri?: string
  size?: number
}) {
  const styles = useStyles()
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("")
  const box = { width: size, height: size, borderRadius: size / 2 }

  return (
    <View style={[styles.ring, box]}>
      {uri ? (
        <Image source={{ uri }} style={box} contentFit="cover" />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.36 }]}>
          {initials || "?"}
        </Text>
      )}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  ring: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.secondary,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radius.full,
  },
  initials: { fontFamily: fonts.titleSemi, color: colors.primary },
}))
