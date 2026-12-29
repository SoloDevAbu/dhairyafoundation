import { ChevronRight } from "lucide-react-native"
import { Text, View } from "react-native"

import { AmbulancePhoto } from "@/components/ambulance/ambulance-photo"
import { DriverAvatar } from "@/components/ambulance/driver-avatar"
import { FacilityChips } from "@/components/ambulance/facility-chips"
import { Rating } from "@/components/ambulance/rating"
import { PressableArea } from "@/components/ui"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import type { DriverResponse } from "@/features/booking/types"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * One accepting driver on the comparison list (docs/api-contracts.md card):
 * driver photo, ambulance photo, verified, category, facilities, rating,
 * ₹/km and estimated total. No contact, documents or exact position.
 */
export function ResponseCard({
  response,
  onPress,
  badge,
}: {
  response: DriverResponse
  onPress: () => void
  /** e.g. "Lowest price" / "Top rated". */
  badge?: string
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const d = response
  return (
    <PressableArea
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${d.name}, ${CATEGORY_LABELS[d.category]} ambulance, estimated ${inrFromPaise(response.estimatedFarePaise)}. View details`}
    >
      <View style={styles.top}>
        <View style={styles.photo}>
          <AmbulancePhoto
            category={d.category}
            photoUrl={d.ambulancePhotoUrl}
            height={86}
          />
        </View>
        <View style={styles.price}>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
          <Text style={styles.total}>{inrFromPaise(response.estimatedFarePaise)}</Text>
          <Text style={styles.estimate}>estimated total</Text>
          <Text style={styles.rate}>{ratePerKm(response.ratePaisePerKm)}</Text>
        </View>
      </View>

      <View style={styles.driverRow}>
        <DriverAvatar
          name={d.name}
          photoUrl={d.photoUrl}
          verified={d.verified}
          size={44}
        />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {d.name}
          </Text>
          <View style={styles.meta}>
            <Text style={styles.category}>{CATEGORY_LABELS[d.category]}</Text>
            <Text style={styles.dot}>·</Text>
            <Rating average={d.averageRating} count={d.reviewCount} />
          </View>
        </View>
        <ChevronRight size={20} color={colors.mutedForeground} />
      </View>

      <FacilityChips facilities={d.facilities} max={3} />
    </PressableArea>
  )
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
  },
  top: { flexDirection: "row", gap: 12 },
  photo: { flex: 1 },
  price: { width: 112, alignItems: "flex-end", justifyContent: "center" },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.successSoft,
    marginBottom: 4,
  },
  badgeText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.successText },
  total: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  estimate: { fontFamily: fonts.body, fontSize: 11, color: colors.mutedForeground },
  rate: {
    marginTop: 4,
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.primary,
  },
  driverRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  category: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.mutedForeground },
  dot: { color: colors.mutedForeground },
}))
