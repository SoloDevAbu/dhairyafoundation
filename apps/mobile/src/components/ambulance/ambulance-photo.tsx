import { Image } from "expo-image"
import { Text, View } from "react-native"
import Svg, { Circle, Path, Rect } from "react-native-svg"

import { CATEGORY_LABELS } from "@/features/booking/catalog"
import type { AmbulanceCategory } from "@/features/booking/types"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Approved ambulance photo, with the category on it. When there is no photo it
 * draws a side-view vehicle, never a stock photo.
 */
export function AmbulancePhoto({
  category,
  photoUrl,
  height = 120,
  label,
}: {
  category: AmbulanceCategory
  /** Short-lived signed URL. */
  photoUrl?: string | null
  height?: number
  /** Small caption at the bottom (vehicle model). */
  label?: string
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View
      style={[styles.box, { height }]}
      accessibilityRole="image"
      accessibilityLabel={`${CATEGORY_LABELS[category]} ambulance photo`}
    >
      {photoUrl ? (
        <Image
          source={{ uri: photoUrl }}
          style={styles.photo}
          contentFit="cover"
          accessible={false}
        />
      ) : (
        <Svg width={height * 1.6} height={height * 0.7} viewBox="0 0 160 70">
          {/* body */}
          <Path
            d="M6 52V22c0-4 3-7 7-7h78c3 0 5 1 7 3l18 18h22c6 0 10 4 10 10v6z"
            fill={colors.card}
            stroke={colors.mutedForeground}
            strokeWidth={2}
          />
          {/* window */}
          <Path d="M100 20h6l14 15h-20z" fill={colors.mutedForeground} opacity={0.6} />
          {/* stripe */}
          <Rect x={6} y={38} width={142} height={5} fill={colors.primary} />
          {/* cross */}
          <Path d="M44 20h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill={colors.primary} />
          {/* light bar */}
          <Rect x={22} y={10} width={18} height={5} rx={2} fill={colors.primary} />
          <Rect x={40} y={10} width={18} height={5} rx={2} fill={colors.warning} />
          {/* wheels */}
          <Circle cx={34} cy={54} r={9} fill={colors.foreground} />
          <Circle cx={34} cy={54} r={4} fill={colors.card} />
          <Circle cx={126} cy={54} r={9} fill={colors.foreground} />
          <Circle cx={126} cy={54} r={4} fill={colors.card} />
        </Svg>
      )}
      <View style={styles.tag}>
        <Text style={styles.tagText}>{CATEGORY_LABELS[category]}</Text>
      </View>
      {label ? (
        <Text style={styles.caption} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  box: {
    width: "100%",
    borderRadius: radius.md,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photo: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  tag: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.foreground },
  caption: {
    position: "absolute",
    bottom: 6,
    right: 10,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: colors.foreground,
    backgroundColor: colors.card,
    paddingHorizontal: 6,
    borderRadius: 4,
  },
}))
