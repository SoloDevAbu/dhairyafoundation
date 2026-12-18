import { router, useLocalSearchParams } from "expo-router"
import { CircleAlert, Clock, Radio } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Alert, Text, View } from "react-native"

import { HelplineButton, ResponseCard, RouteSummary } from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, PressableArea, SegmentedControl } from "@/components/ui"
import {
  type SortKey,
  sortResponses,
  useBooking,
} from "@/features/booking/booking-context"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import type { AmbulanceCategory } from "@/features/booking/types"
import { countdown, useNow } from "@/features/booking/use-now"
import { formatKm } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type CategoryFilter = "all" | AmbulanceCategory
const FILTERS: CategoryFilter[] = ["all", "basic", "medium", "advanced"]

const CLOSED_TEXT = {
  expired: {
    title: "Time is up",
    body: "The response window closed. You can send a new request or call our helpline.",
  },
  no_drivers_available: {
    title: "No driver could take this trip",
    body: "Every driver in the city declined or is unavailable. Call our helpline and we will help you.",
  },
  cancelled: {
    title: "Request cancelled",
    body: "You cancelled this request. Nothing was booked.",
  },
} as const

/**
 * Waiting + comparison (docs/user-booking-flow.md): one card per accepting
 * driver, arriving live. Sort by earliest / price / rating, filter by category.
 * Selection stays local; nothing is reserved until Confirm.
 */
export default function RequestScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const now = useNow()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { requests, cancelRequest } = useBooking()
  const [sort, setSort] = useState<SortKey>("earliest")
  const [filter, setFilter] = useState<CategoryFilter>("all")

  const request = requests.find((r) => r.id === id)

  if (!request) {
    return (
      <ScreenContainer header={<ScreenHeader title="Request" />}>
        <Text style={styles.sub}>This request was not found.</Text>
        <Button label="Back to Ambulance" onPress={() => router.replace("/home")} />
      </ScreenContainer>
    )
  }

  const accepted = request.responses.filter((r) => r.status === "accepted")
  const declined = request.responses.filter(
    (r) => r.status === "rejected" || r.status === "withdrawn"
  ).length
  const waiting = request.responses.filter((r) => r.status === "pending").length
  const shown = sortResponses(
    filter === "all" ? accepted : accepted.filter((r) => r.driver.category === filter),
    sort
  )
  const cheapest = accepted.length > 1
    ? Math.min(...accepted.map((r) => r.estimatedFarePaise))
    : null
  const topRating = accepted.length > 1
    ? Math.max(...accepted.map((r) => r.driver.averageRating ?? 0))
    : null

  const confirmCancel = () =>
    Alert.alert(
      "Cancel this request?",
      "Drivers who accepted will be told the request closed.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Cancel Request",
          style: "destructive",
          onPress: () => cancelRequest(request.id),
        },
      ]
    )

  const collecting = request.status === "collecting"
  const closed =
    request.status === "expired" ||
    request.status === "no_drivers_available" ||
    request.status === "cancelled"

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Choose your ambulance"
          subtitle={`${request.city.name} · ${formatKm(request.distanceKm)}`}
          right={<HelplineButton compact />}
        />
      }
      footer={
        collecting ? (
          <Button label="Cancel Request" variant="secondary" onPress={confirmCancel} />
        ) : closed ? (
          <Button label="Start a New Request" onPress={() => router.replace("/home")} />
        ) : undefined
      }
    >
      <View style={styles.status}>
        <RouteSummary
          pickup={request.pickup.name}
          drop={request.destination.name}
          compact
        />
        {collecting ? (
          <>
            <View style={styles.liveRow}>
              <Radio size={16} color={colors.primary} />
              <Text style={styles.liveText}>
                Sent to {request.recipients} verified drivers in {request.city.name}
              </Text>
            </View>
            <View style={styles.counts}>
              <Count value={accepted.length} label="accepted" tone="success" />
              <Count value={waiting} label="waiting" tone="neutral" />
              <Count value={declined} label="declined" tone="neutral" />
              <View style={styles.timer}>
                <Clock size={14} color={colors.primary} />
                <Text style={styles.timerText}>{countdown(request.expiresAt, now)}</Text>
              </View>
            </View>
          </>
        ) : null}
      </View>

      {request.status === "confirmed" && request.bookingId ? (
        <View style={styles.closed}>
          <Text style={styles.closedTitle}>Booked</Text>
          <Text style={styles.sub}>You already confirmed a driver for this request.</Text>
          <Button
            label="Open Booking"
            onPress={() =>
              router.replace({
                pathname: "/booking/[id]",
                params: { id: request.bookingId! },
              })
            }
          />
        </View>
      ) : null}

      {closed ? (
        <View style={styles.closed}>
          <CircleAlert size={28} color={colors.primary} />
          <Text style={styles.closedTitle}>
            {CLOSED_TEXT[request.status as keyof typeof CLOSED_TEXT].title}
          </Text>
          <Text style={styles.sub}>
            {CLOSED_TEXT[request.status as keyof typeof CLOSED_TEXT].body}
          </Text>
          <HelplineButton />
        </View>
      ) : null}

      {collecting ? (
        <View style={styles.list}>
          <SegmentedControl<SortKey>
            options={[
              { value: "earliest", label: "Earliest" },
              { value: "price", label: "Lowest price" },
              { value: "rating", label: "Top rated" },
            ]}
            value={sort}
            onChange={setSort}
          />
          <View style={styles.filters} accessibilityRole="radiogroup">
            {FILTERS.map((f) => {
              const active = f === filter
              return (
                <PressableArea
                  key={f}
                  onPress={() => setFilter(f)}
                  style={[styles.filter, active && styles.filterActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {f === "all" ? "All" : CATEGORY_LABELS[f]}
                  </Text>
                </PressableArea>
              )
            })}
          </View>

          {accepted.length === 0 ? (
            <View style={styles.waiting}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.waitingTitle}>Waiting for drivers to respond…</Text>
              <Text style={styles.sub}>
                Accepting drivers appear here with their price. You can keep
                this screen open or come back later.
              </Text>
            </View>
          ) : shown.length === 0 ? (
            <Text style={styles.sub}>No {filter} ambulance has accepted yet.</Text>
          ) : (
            shown.map((r) => (
              <ResponseCard
                key={r.responseId}
                response={r}
                badge={
                  r.estimatedFarePaise === cheapest
                    ? "Lowest price"
                    : r.driver.averageRating !== null &&
                        r.driver.averageRating === topRating
                      ? "Top rated"
                      : undefined
                }
                onPress={() =>
                  router.push({
                    pathname: "/request/driver/[responseId]",
                    params: { responseId: r.responseId, requestId: request.id },
                  })
                }
              />
            ))
          )}
          <Text style={styles.footnote}>
            Prices are estimates for {formatKm(request.distanceKm)} at each
            driver&apos;s ₹/km. Facilities are verified by the NGO one by one.
          </Text>
        </View>
      ) : null}
    </ScreenContainer>
  )
}

function Count({
  value,
  label,
  tone,
}: {
  value: number
  label: string
  tone: "success" | "neutral"
}) {
  const styles = useStyles()
  return (
    <View style={styles.count}>
      <Text style={[styles.countValue, tone === "success" && styles.countSuccess]}>
        {value}
      </Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  status: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 14,
  },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  liveText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  counts: { flexDirection: "row", alignItems: "center", gap: 16 },
  count: { alignItems: "flex-start" },
  countValue: { fontFamily: fonts.title, fontSize: 20, color: colors.foreground },
  countSuccess: { color: colors.successText },
  countLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  timer: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  timerText: { fontFamily: fonts.mono, fontSize: 14, color: colors.primary },
  list: { gap: 12 },
  filters: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  filter: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: "center",
  },
  filterActive: { backgroundColor: colors.foreground, borderColor: colors.foreground },
  filterText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.foreground },
  filterTextActive: { color: colors.background },
  waiting: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  waitingTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  sub: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
    textAlign: "center",
  },
  closed: {
    alignItems: "center",
    gap: 10,
    padding: 20,
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closedTitle: { fontFamily: fonts.title, fontSize: 18, color: colors.foreground },
  footnote: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
    lineHeight: 18,
  },
}))
