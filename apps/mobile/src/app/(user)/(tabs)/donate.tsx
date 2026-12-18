import { router } from "expo-router"
import { BellOff, ChevronRight, Hospital, MapPin } from "lucide-react-native"
import { Text, View } from "react-native"

import { ScreenContainer, TabHeader } from "@/components/common"
import { Badge, Card, PressableArea } from "@/components/ui"
import {
  type DonorAlert,
  MOCK_DONOR_ALERTS,
} from "@/features/blood/mock-donor-alerts"
import { useProfile } from "@/features/profile/profile-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Donate tab: blood requests from other people near you (the same ones sent by SMS).
 * The Blood tab is only for asking for blood yourself.
 */
export default function DonateScreen() {
  const styles = useStyles()
  const { profile } = useProfile()
  const alerts = MOCK_DONOR_ALERTS

  return (
    <ScreenContainer inTabs>
      <TabHeader
        title="Requests Near You"
        subtitle={
          profile.bloodGroup
            ? `People nearby who need ${profile.bloodGroup} blood. One donation can save a life.`
            : "People nearby who need blood. Add your blood group in Settings to get matched."
        }
      />

      {alerts.length === 0 ? (
        <Empty />
      ) : (
        <View style={styles.list}>
          {alerts.map((a) => (
            <RequestCard key={a.id} alert={a} />
          ))}
        </View>
      )}
    </ScreenContainer>
  )
}

function RequestCard({ alert: a }: { alert: DonorAlert }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <PressableArea
      onPress={() =>
        router.push({ pathname: "/donor-alert/[id]", params: { id: a.id } })
      }
      accessibilityRole="button"
      accessibilityLabel={`${a.patientName} needs ${a.units} units ${a.bloodGroup} blood at ${a.hospital}, ${a.distanceKm} km away. Open to respond`}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <View style={styles.badges}>
          <Badge label={`${a.bloodGroup} Urgent`} />
          <Badge label={`${a.distanceKm} km`} />
        </View>
        <Text style={styles.time}>{a.sentAgo}</Text>
      </View>

      <View style={styles.gap4}>
        <Text style={styles.title}>
          {a.patientName} needs {a.bloodGroup} Blood
        </Text>
        <Text style={styles.muted}>
          {a.units} Unit{a.units > 1 ? "s" : ""} · {a.urgencyLabel}
        </Text>
      </View>

      <View style={styles.gap4}>
        <View style={styles.iconRow}>
          <Hospital size={16} color={colors.primary} />
          <Text style={styles.hospital}>{a.hospital}</Text>
        </View>
        <View style={styles.iconRow}>
          <MapPin size={16} color={colors.mutedForeground} />
          <Text style={styles.muted}>
            {a.area}, {a.city}
          </Text>
        </View>
      </View>

      <View style={styles.cta}>
        <Text style={styles.ctaText}>View &amp; Respond</Text>
        <ChevronRight size={18} color={colors.primary} />
      </View>
    </PressableArea>
  )
}

function Empty() {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Card style={styles.empty}>
      <BellOff size={32} color={colors.mutedForeground} />
      <Text style={styles.title}>No requests right now</Text>
      <Text style={[styles.muted, styles.center]}>
        We will SMS you and show it here when someone nearby needs your blood
        group.
      </Text>
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { gap: 12 },
  gap4: { gap: 4 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badges: { flexDirection: "row", gap: 6 },
  time: { fontFamily: fonts.mono, fontSize: 12, color: colors.mutedForeground },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  center: { textAlign: "center" },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  hospital: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
    flexShrink: 1,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ctaText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.primary },
  empty: { alignItems: "center", paddingVertical: 32 },
}))
