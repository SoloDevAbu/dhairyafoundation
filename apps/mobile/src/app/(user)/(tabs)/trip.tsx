import { router, useFocusEffect } from "expo-router"
import { ArrowRight, CalendarPlus, Clock, Navigation } from "lucide-react-native"
import { useCallback, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { BookingCard, RouteSummary } from "@/components/ambulance"
import { ScreenContainer, TabHeader } from "@/components/common"
import { Button, Card, SegmentedControl } from "@/components/ui"
import { useBooking } from "@/features/booking/booking-context"
import { countdown, useNow } from "@/features/booking/use-now"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Tab = "upcoming" | "past"

/** My Trips: open request, live trip, upcoming and past bookings. */
export default function TripsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const now = useNow()
  const { bookings, activeRequest, liveBooking, loading, error, refresh } =
    useBooking()
  useFocusEffect(
    useCallback(() => {
      void refresh()
    }, [refresh])
  )
  const [tab, setTab] = useState<Tab>("upcoming")

  const upcoming = bookings
    .filter((b) => b.status === "confirmed")
    .sort((a, b) => a.scheduledStart - b.scheduledStart)
  const past = bookings
    .filter(
      (b) => b.status === "completed" || b.status === "cancelled" || b.status === "no_show"
    )
    .sort((a, b) => b.scheduledStart - a.scheduledStart)
  const list = tab === "upcoming" ? upcoming : past

  const open = (id: string) => router.push({ pathname: "/booking/[id]", params: { id } })

  return (
    <ScreenContainer inTabs>
      <TabHeader title="My Trips" subtitle="Requests, bookings and live trips" />

      {liveBooking ? (
        <Card style={styles.live}>
          <View style={styles.liveHead}>
            <View style={styles.liveDot} />
            <Text style={styles.liveTitle}>Live trip · {liveBooking.code}</Text>
          </View>
          <RouteSummary
            pickup={liveBooking.pickup.name}
            drop={liveBooking.destination.name}
            compact
          />
          <Button
            label="Track Live"
            icon={<Navigation size={18} color={colors.primaryForeground} />}
            onPress={() =>
              router.push({ pathname: "/booking/track/[id]", params: { id: liveBooking.id } })
            }
          />
        </Card>
      ) : null}

      {activeRequest ? (
        <Card>
          <View style={styles.between}>
            <Text style={styles.cardTitle}>Request open</Text>
            <View style={styles.timer}>
              <Clock size={14} color={colors.primary} />
              <Text style={styles.timerText}>{countdown(activeRequest.expiresAt, now)}</Text>
            </View>
          </View>
          <Text style={styles.muted}>
            {activeRequest.accepted} drivers accepted. Compare and choose one.
          </Text>
          <Button
            label="View Responses"
            variant="outline"
            icon={<ArrowRight size={18} color={colors.primary} />}
            onPress={() =>
              router.push({ pathname: "/request/[id]", params: { id: activeRequest.id } })
            }
          />
        </Card>
      ) : null}

      <SegmentedControl<Tab>
        options={[
          { value: "upcoming", label: `Upcoming (${upcoming.length})` },
          { value: "past", label: `Past (${past.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {error ? (
        <View style={styles.empty}>
          <Text style={styles.muted}>{error.message}</Text>
          <Button label="Try Again" variant="secondary" onPress={refresh} />
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : list.length === 0 && error ? null : list.length === 0 ? (
        <View style={styles.empty}>
          <CalendarPlus size={32} color={colors.mutedForeground} />
          <Text style={styles.emptyTitle}>
            {tab === "upcoming" ? "No upcoming bookings" : "No past trips yet"}
          </Text>
          <Text style={styles.muted}>
            Book an ambulance: compare verified drivers and pick a time that suits you.
          </Text>
          <Button label="Book an Ambulance" onPress={() => router.navigate("/home")} />
        </View>
      ) : (
        <View style={styles.list}>
          {list.map((b) => (
            <BookingCard key={b.id} booking={b} onPress={() => open(b.id)} />
          ))}
        </View>
      )}
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mutedForeground, textAlign: "center" },
  live: { borderColor: colors.successBorder },
  liveHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.success },
  liveTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  timerText: { fontFamily: fonts.mono, fontSize: 13, color: colors.primary },
  list: { gap: 12 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 32 },
  emptyTitle: { fontFamily: fonts.titleSemi, fontSize: 17, color: colors.foreground },
}))
