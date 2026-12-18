import { CalendarClock, ChevronRight } from "lucide-react-native"
import { Text, View } from "react-native"

import { DriverAvatar } from "@/components/ambulance/driver-avatar"
import { RouteSummary } from "@/components/ambulance/route-summary"
import { Badge, PressableArea } from "@/components/ui"
import { BOOKING_STATUS_LABELS, CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import type { Booking } from "@/features/booking/types"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const TONE = {
  confirmed: "primary",
  driver_en_route: "success",
  arrived_at_pickup: "success",
  in_progress: "success",
  completed: "neutral",
  cancelled: "destructive",
  no_show: "destructive",
} as const

/** Upcoming / past booking row: time, code, status, route, driver, fare. */
export function BookingCard({
  booking: b,
  onPress,
}: {
  booking: Booking
  onPress: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <PressableArea
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`Booking ${b.code}, ${BOOKING_STATUS_LABELS[b.status]}`}
    >
      <View style={styles.head}>
        <View style={styles.when}>
          <CalendarClock size={16} color={colors.primary} />
          <Text style={styles.whenText}>
            {relativeIstDate(b.scheduledStart)} · {formatIstTime(b.scheduledStart)}
          </Text>
        </View>
        <Badge label={BOOKING_STATUS_LABELS[b.status]} tone={TONE[b.status]} />
      </View>
      <RouteSummary pickup={b.pickup.name} drop={b.destination.name} compact />
      <View style={styles.foot}>
        <DriverAvatar initials={b.driver.initials} verified={b.driver.verified} size={36} />
        <View style={styles.flex}>
          <Text style={styles.driver} numberOfLines={1}>
            {b.driver.name}
          </Text>
          <Text style={styles.meta}>
            {CATEGORY_LABELS[b.driver.category]} · <Text style={styles.code}>{b.code}</Text>
          </Text>
        </View>
        <Text style={styles.fare}>{inrFromPaise(b.agreedFarePaise)}</Text>
        <ChevronRight size={18} color={colors.mutedForeground} />
      </View>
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
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  when: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  whenText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  flex: { flex: 1 },
  driver: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  code: { fontFamily: fonts.mono },
  fare: { fontFamily: fonts.title, fontSize: 16, color: colors.foreground },
}))
