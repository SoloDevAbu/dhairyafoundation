import { router, useLocalSearchParams } from "expo-router"
import { Banknote, CalendarClock } from "lucide-react-native"
import { useRef, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import {
  DriverAvatar,
  HelplineButton,
  Rating,
  RouteSummary,
} from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, Card } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import { formatIstDate, formatIstTime } from "@/features/booking/schedule"
import { formatKm } from "@/features/maps/geo"
import { RouteMap } from "@/features/maps/route-map"
import { useRoute } from "@/features/maps/use-route"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { confirmBooking, getDriverCard } from "@/services/ambulance"

/** Final check before booking: ambulance, time, route, price, payment. One Confirm. */
export default function ReviewScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { requestId, responseId, startAt } = useLocalSearchParams<{
    requestId: string
    responseId: string
    startAt: string
  }>()
  const { requests, refresh } = useBooking()
  const [busy, setBusy] = useState(false)
  const submitted = useRef(false)

  const request = requests.find((r) => r.id === requestId)
  const card = useLoad(responseId, () => getDriverCard(responseId))
  const { route } = useRoute(
    request?.pickup.coords,
    request?.destination.coords
  )
  const startMs = Date.parse(startAt)
  const d = card.data

  if (!request || !d || !Number.isFinite(startMs)) {
    return (
      <ScreenContainer
        header={
          <ScreenHeader title="Review" right={<HelplineButton compact />} />
        }
      >
        {card.loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={styles.muted}>
              {card.error?.message ?? "This choice is no longer available."}
            </Text>
            <Button label="Go Back" onPress={() => router.back()} />
          </>
        )}
      </ScreenContainer>
    )
  }

  const confirm = async () => {
    // One tap = one booking, even on a double tap.
    if (submitted.current) return
    submitted.current = true
    setBusy(true)
    const res = await confirmBooking({
      requestId,
      responseId,
      startAt,
      payment: "cash",
    })
    if (res.ok) await refresh()
    setBusy(false)
    if (!res.ok) {
      submitted.current = false
      const pickAgain = res.code === "SLOT_UNAVAILABLE"
      showAlert(
        "Could not confirm",
        res.message,
        pickAgain
          ? [{ text: "Choose Another Time", onPress: () => router.back() }]
          : [{ text: "OK" }]
      )
      return
    }
    router.dismissAll()
    router.push({
      pathname: "/booking/[id]",
      params: { id: res.data, fresh: "1" },
    })
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Review booking"
          subtitle="Nothing is booked until you confirm"
          right={<HelplineButton compact />}
        />
      }
      footer={
        <Button
          label={`Confirm Booking · ${inrFromPaise(d.estimatedFarePaise)}`}
          loading={busy}
          onPress={confirm}
        />
      }
    >
      <View style={styles.mapBox}>
        <RouteMap
          preview
          pickup={request.pickup.coords}
          drop={request.destination.coords}
          route={route?.path}
          padding={{ top: 36, right: 36, bottom: 36, left: 36 }}
        />
      </View>

      <Card>
        <View style={styles.when}>
          <CalendarClock size={20} color={colors.primary} />
          <View style={styles.flex}>
            <Text style={styles.whenDate}>{formatIstDate(startMs)}</Text>
            <Text style={styles.muted}>
              Pickup at {formatIstTime(startMs)} (IST)
            </Text>
          </View>
        </View>
        <RouteSummary
          pickup={request.pickup.name}
          pickupDetail={request.pickup.detail}
          drop={request.destination.name}
          dropDetail={request.destination.detail}
        />
      </Card>

      <Card>
        <View style={styles.driver}>
          <DriverAvatar
            name={d.name}
            photoUrl={d.photoUrl}
            verified={d.verified}
            size={48}
          />
          <View style={styles.flex}>
            <Text style={styles.name}>{d.name}</Text>
            <Text style={styles.muted}>
              {CATEGORY_LABELS[d.category]} · {d.vehicleModel}
            </Text>
          </View>
          <Rating average={d.averageRating} count={d.reviewCount} />
        </View>
        <View style={styles.divider} />
        <Line label="Rate" value={ratePerKm(d.ratePaisePerKm)} />
        <Line label="Distance" value={formatKm(request.distanceKm)} />
        <Line label="Estimated total" value={inrFromPaise(d.estimatedFarePaise)} strong />
      </Card>

      <Card>
        <View style={styles.when}>
          <Banknote size={20} color={colors.primary} />
          <View style={styles.flex}>
            <Text style={styles.payLabel}>Cash to driver</Text>
            <Text style={styles.muted}>
              Pay after the trip. Nothing to pay now.
            </Text>
          </View>
        </View>
      </Card>

      <Text style={styles.footnote}>
        By confirming, {d.name} is booked for this time. Other drivers are told
        the request closed. You can change the time or cancel from My Trips.
      </Text>
    </ScreenContainer>
  )
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const styles = useStyles()
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, strong && styles.lineStrong]}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  mapBox: {
    height: 180,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  when: { flexDirection: "row", gap: 12, alignItems: "center" },
  whenDate: { fontFamily: fonts.title, fontSize: 18, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.mutedForeground },
  driver: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  divider: { height: 1, backgroundColor: colors.border },
  line: { flexDirection: "row", justifyContent: "space-between" },
  lineLabel: { fontFamily: fonts.body, fontSize: 14, color: colors.mutedForeground },
  lineValue: { fontFamily: fonts.mono, fontSize: 14, color: colors.foreground },
  lineStrong: { fontFamily: fonts.title, fontSize: 20 },
  payLabel: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  footnote: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
}))
