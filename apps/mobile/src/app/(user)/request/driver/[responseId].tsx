import { router, useLocalSearchParams } from "expo-router"
import { CalendarDays, ShieldCheck } from "lucide-react-native"
import { Text, View } from "react-native"

import {
  AmbulancePhoto,
  DriverAvatar,
  FacilityChips,
  HelplineButton,
  Rating,
} from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, Card } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { CATEGORY_HINTS, CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import { formatKm } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Selected driver's verified profile and frozen quote, before choosing a time. */
export default function DriverDetailScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { responseId, requestId } = useLocalSearchParams<{
    responseId: string
    requestId: string
  }>()
  const { requests } = useBooking()
  const request = requests.find((r) => r.id === requestId)
  const response = request?.responses.find((r) => r.responseId === responseId)
  const available = request?.status === "collecting" && response?.status === "accepted"

  if (!request || !response) {
    return (
      <ScreenContainer header={<ScreenHeader title="Driver" />}>
        <Text style={styles.body}>This driver is not available.</Text>
      </ScreenContainer>
    )
  }
  const d = response.driver

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={d.name}
          subtitle={`${CATEGORY_LABELS[d.category]} ambulance`}
          right={<HelplineButton compact />}
        />
      }
      footer={
        available ? (
          <Button
            label="Choose Date & Time"
            icon={<CalendarDays size={18} color={colors.primaryForeground} />}
            onPress={() =>
              router.push({
                pathname: "/request/schedule/[responseId]",
                params: { responseId, requestId },
              })
            }
          />
        ) : (
          <Button label="See Other Drivers" variant="secondary" onPress={() => router.back()} />
        )
      }
    >
      {!available ? (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            This driver is no longer available for this request. Please choose
            another driver.
          </Text>
        </View>
      ) : null}

      <AmbulancePhoto category={d.category} height={170} label={d.vehicleModel} />

      <View style={styles.driver}>
        <DriverAvatar initials={d.initials} verified={d.verified} size={60} />
        <View style={styles.flex}>
          <Text style={styles.name}>{d.name}</Text>
          <Rating average={d.averageRating} count={d.reviewCount} />
          {d.verified ? (
            <View style={styles.verified}>
              <ShieldCheck size={14} color={colors.successText} />
              <Text style={styles.verifiedText}>Documents verified by Dhairya Foundation</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Card>
        <Text style={styles.section}>{CATEGORY_LABELS[d.category]} ambulance</Text>
        <Text style={styles.body}>{CATEGORY_HINTS[d.category]}</Text>
        <Text style={styles.label}>Verified facilities</Text>
        <FacilityChips facilities={d.facilities} />
      </Card>

      <Card>
        <Text style={styles.section}>Price</Text>
        <Row label="Rate" value={ratePerKm(response.ratePaisePerKm)} mono />
        <Row label="Distance (shortest road)" value={formatKm(request.distanceKm)} mono />
        <View style={styles.divider} />
        <Row label="Estimated total" value={inrFromPaise(response.estimatedFarePaise)} strong />
        <Text style={styles.note}>
          This quote is fixed for this request. No base fare. You pay after the
          trip, in cash or online.
        </Text>
      </Card>
    </ScreenContainer>
  )
}

function Row({
  label,
  value,
  mono,
  strong,
}: {
  label: string
  value: string
  mono?: boolean
  strong?: boolean
}) {
  const styles = useStyles()
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, mono && styles.mono, strong && styles.strong]}>
        {value}
      </Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1, gap: 4 },
  driver: { flexDirection: "row", alignItems: "center", gap: 14 },
  name: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  verified: { flexDirection: "row", alignItems: "center", gap: 6 },
  verifiedText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.successText },
  section: { fontFamily: fonts.titleSemi, fontSize: 17, color: colors.foreground },
  body: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.mutedForeground },
  label: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.foreground },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowLabel: { fontFamily: fonts.body, fontSize: 14, color: colors.mutedForeground },
  rowValue: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  mono: { fontFamily: fonts.mono },
  strong: { fontFamily: fonts.title, fontSize: 22 },
  divider: { height: 1, backgroundColor: colors.border },
  note: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  warn: { padding: 12, borderRadius: radius.md, backgroundColor: colors.secondary },
  warnText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.destructive },
}))
