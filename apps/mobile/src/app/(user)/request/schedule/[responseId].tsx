import { router, useLocalSearchParams } from "expo-router"
import { CalendarX } from "lucide-react-native"
import { useMemo, useState } from "react"
import { Alert, ScrollView, Text, View } from "react-native"

import { DriverAvatar, HelplineButton } from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import {
  BOOKING_ERROR_TEXT,
  useBooking,
} from "@/features/booking/booking-context"
import {
  formatIstDate,
  formatIstTime,
  horizonDates,
  istInstant,
  istParts,
  plannedDurationMin,
  slotsForDate,
} from "@/features/booking/schedule"
import type { Slot } from "@/features/booking/types"
import { formatDuration } from "@/features/maps/geo"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

const PERIODS = [
  { label: "Morning", from: 0, to: 12 },
  { label: "Afternoon", from: 12, to: 17 },
  { label: "Evening", from: 17, to: 21 },
  { label: "Night", from: 21, to: 24 },
]

/**
 * Pick a date, then a free start time for the chosen driver (IST).
 * Also used to reschedule a confirmed booking with the same driver.
 */
export default function ScheduleScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { responseId, requestId, bookingId } = useLocalSearchParams<{
    responseId: string
    requestId?: string
    bookingId?: string
  }>()
  const { requests, bookings, busyFor, rescheduleBooking } = useBooking()

  const booking = bookingId ? bookings.find((b) => b.id === bookingId) : undefined
  const request = requestId ? requests.find((r) => r.id === requestId) : undefined
  const response = request?.responses.find((r) => r.responseId === responseId)
  const driver = booking?.driver ?? response?.driver
  const distanceKm = booking?.distanceKm ?? request?.distanceKm ?? 0

  const dates = useMemo(() => horizonDates(), [])
  const busy = useMemo(
    () => (driver ? busyFor(driver, bookingId) : []),
    [driver, busyFor, bookingId]
  )
  const slotsByDate = useMemo(() => {
    const map = new Map<string, Slot[]>()
    if (!driver) return map
    for (const d of dates) map.set(d, slotsForDate(driver, d, distanceKm, busy))
    return map
  }, [driver, dates, distanceKm, busy])

  const firstOpen = dates.find((d) => (slotsByDate.get(d)?.length ?? 0) > 0)
  const [date, setDate] = useState<string | undefined>(firstOpen)
  const [slot, setSlot] = useState<Slot | null>(null)

  if (!driver) {
    return (
      <ScreenContainer header={<ScreenHeader title="Choose time" />}>
        <Text style={styles.muted}>This driver is not available.</Text>
      </ScreenContainer>
    )
  }

  const daySlots = date ? (slotsByDate.get(date) ?? []) : []
  const tripMin = plannedDurationMin(distanceKm)

  const next = () => {
    if (!slot) return
    if (booking) {
      const res = rescheduleBooking(booking.id, slot)
      if (!res.ok) {
        Alert.alert("Time not available", BOOKING_ERROR_TEXT[res.error])
        return
      }
      Alert.alert(
        "Time changed",
        `${formatIstDate(slot.start)} at ${formatIstTime(slot.start)}. ${driver.name} has been informed.`
      )
      router.back()
      return
    }
    router.push({
      pathname: "/request/review",
      params: { requestId: requestId!, responseId, start: String(slot.start) },
    })
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={booking ? "Change time" : "Choose date & time"}
          subtitle={`Times in IST · trip about ${formatDuration(tripMin)}`}
          right={<HelplineButton compact />}
        />
      }
      footer={
        <View style={styles.footer}>
          {slot ? (
            <Text style={styles.chosen}>
              {formatIstDate(slot.start)} · {formatIstTime(slot.start)}
            </Text>
          ) : (
            <Text style={styles.muted}>Pick a start time</Text>
          )}
          <Button
            label={booking ? "Confirm New Time" : "Review Booking"}
            disabled={!slot}
            onPress={next}
          />
        </View>
      }
    >
      <View style={styles.driverRow}>
        <DriverAvatar initials={driver.initials} verified={driver.verified} size={40} />
        <View style={styles.flex}>
          <Text style={styles.driverName}>{driver.name}</Text>
          <Text style={styles.muted}>Showing only this driver&apos;s free times</Text>
        </View>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dates}
      >
        {dates.map((d) => {
          const count = slotsByDate.get(d)?.length ?? 0
          const p = istParts(istInstant(d, "12:00"))
          const active = d === date
          const full = count === 0
          return (
            <PressableArea
              key={d}
              disabled={full}
              onPress={() => {
                setDate(d)
                setSlot(null)
              }}
              style={[styles.date, active && styles.dateActive, full && styles.dateFull]}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: full }}
              accessibilityLabel={`${WEEKDAYS[p.weekday]} ${p.day}, ${full ? "no free times" : `${count} free times`}`}
            >
              <Text style={[styles.dateDay, active && styles.dateTextActive]}>
                {WEEKDAYS[p.weekday]}
              </Text>
              <Text style={[styles.dateNum, active && styles.dateTextActive]}>{p.day}</Text>
              <Text style={[styles.dateCount, active && styles.dateTextActive]}>
                {full ? "Full" : `${count} free`}
              </Text>
            </PressableArea>
          )
        })}
      </ScrollView>

      {daySlots.length === 0 ? (
        <View style={styles.empty}>
          <CalendarX size={28} color={colors.mutedForeground} />
          <Text style={styles.emptyTitle}>No free time on this day</Text>
          <Text style={styles.muted}>
            Choose another date, or go back and pick another driver.
          </Text>
        </View>
      ) : (
        PERIODS.map((period) => {
          const list = daySlots.filter((s) => {
            const h = istParts(s.start).hour
            return h >= period.from && h < period.to
          })
          if (list.length === 0) return null
          return (
            <View key={period.label} style={styles.period}>
              <Text style={styles.periodTitle}>{period.label}</Text>
              <View style={styles.grid}>
                {list.map((s) => {
                  const active = slot?.start === s.start
                  return (
                    <PressableArea
                      key={s.start}
                      onPress={() => setSlot(s)}
                      style={[styles.time, active && styles.timeActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.timeText, active && styles.timeTextActive]}>
                        {formatIstTime(s.start)}
                      </Text>
                    </PressableArea>
                  )
                })}
              </View>
            </View>
          )
        })
      )}
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  driverRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  driverName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.mutedForeground },
  dates: { gap: 8, paddingVertical: 2 },
  date: {
    width: 68,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    gap: 2,
  },
  dateActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateFull: { backgroundColor: colors.blush },
  dateDay: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.mutedForeground },
  dateNum: { fontFamily: fonts.title, fontSize: 20, color: colors.foreground },
  dateCount: { fontFamily: fonts.body, fontSize: 11, color: colors.mutedForeground },
  dateTextActive: { color: colors.primaryForeground },
  period: { gap: 10 },
  periodTitle: { fontFamily: fonts.titleSemi, fontSize: 15, color: colors.foreground },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  time: {
    width: "31%",
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  timeActive: { backgroundColor: colors.foreground, borderColor: colors.foreground },
  timeText: { fontFamily: fonts.mono, fontSize: 13, color: colors.foreground },
  timeTextActive: { color: colors.background },
  empty: { alignItems: "center", gap: 8, paddingVertical: 32 },
  emptyTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  footer: { gap: 8 },
  chosen: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground, textAlign: "center" },
}))
