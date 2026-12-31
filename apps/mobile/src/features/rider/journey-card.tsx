import { router } from "expo-router"
import { CalendarClock, ChevronRight } from "lucide-react-native"
import { Text, View } from "react-native"

import { RouteSummary } from "@/components/ambulance"
import { Badge, PressableArea } from "@/components/ui"
import { BOOKING_STATUS_LABELS } from "@/features/booking/catalog"
import { inrFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import { formatKm } from "@/features/maps/geo"
import type { Journey } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Confirmed journey on the driver calendar / home. */
export function JourneyCard({ journey: j }: { journey: Journey }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const live =
    j.status === "driver_en_route" || j.status === "arrived_at_pickup" || j.status === "in_progress"
  return (
    <PressableArea
      onPress={() => router.push({ pathname: "/journey/[id]", params: { id: j.id } })}
      style={[styles.card, live && styles.live]}
      accessibilityRole="button"
      accessibilityLabel={`Journey ${j.code}, ${relativeIstDate(j.scheduledStart)} ${formatIstTime(j.scheduledStart)}`}
    >
      <View style={styles.head}>
        <View style={styles.when}>
          <CalendarClock size={16} color={colors.primary} />
          <Text style={styles.whenText}>
            {relativeIstDate(j.scheduledStart)} · {formatIstTime(j.scheduledStart)} – {formatIstTime(j.expectedEnd)}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.mutedForeground} />
      </View>
      <RouteSummary pickup={j.pickup.name} drop={j.destination.name} compact />
      <View style={styles.foot}>
        <Badge
          label={BOOKING_STATUS_LABELS[j.status]}
          tone={live ? "success" : j.status === "completed" ? "neutral" : "primary"}
        />
        <Text style={styles.meta}>
          {formatKm(j.distanceKm)} · <Text style={styles.code}>{j.code}</Text>
        </Text>
        <Text style={styles.fare}>{inrFromPaise(j.farePaise)}</Text>
      </View>
    </PressableArea>
  )
}

const useStyles = makeStyles((colors) => ({
  card: {
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  live: { borderColor: colors.successBorder, backgroundColor: colors.successSoft },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  when: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  whenText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  foot: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { flex: 1, fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  code: { fontFamily: fonts.mono },
  fare: { fontFamily: fonts.title, fontSize: 16, color: colors.foreground },
}))
