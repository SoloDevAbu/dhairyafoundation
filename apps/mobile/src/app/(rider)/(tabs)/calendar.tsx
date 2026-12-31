import { CalendarOff } from "lucide-react-native"
import { useMemo, useState } from "react"
import { ActivityIndicator, ScrollView, Text, View } from "react-native"

import { Button, Card, PressableArea, Select, Switch } from "@/components/ui"
import {
  formatIstDate,
  horizonDates,
  istDateKey,
  istInstant,
  istParts,
} from "@/features/booking/schedule"
import { JourneyCard } from "@/features/rider/journey-card"
import { useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import type { ApiResult } from "@/services/api"
import {
  blockTime,
  getCalendar,
  setSchedule,
  unblockTime,
  type WorkWindow,
} from "@/services/driver"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const DAY_MS = 86_400_000
const DAY_MIN = 1440

/** Whole hours of a day, as minutes in text (Select works with text values). */
const HOURS = Array.from({ length: 24 }, (_, h) => String(h * 60))

const clock = (minutes: number) => {
  const m = minutes % DAY_MIN
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}
const HOUR_LABELS = Object.fromEntries(HOURS.map((h) => [h, clock(Number(h))]))

const windowText = (w: WorkWindow) =>
  w.end - w.start === DAY_MIN
    ? "24 hours"
    : `${clock(w.start)} – ${clock(w.end)}${w.end > DAY_MIN ? " next day" : ""}`

/**
 * Driver calendar: confirmed journeys per day, blocked days, weekly working
 * hours. Users can only pick starts inside these hours that are still free.
 */
export default function CalendarScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { journeys, refresh } = useRider()
  const dates = useMemo(() => horizonDates().slice(0, 14), [])
  const [date, setDate] = useState(dates[0]!)
  const [saving, setSaving] = useState(false)

  const calendar = useLoad(dates[0]!, () =>
    getCalendar(
      istInstant(dates[0]!, "00:00"),
      istInstant(dates.at(-1)!, "00:00") + DAY_MS
    )
  )
  const windows = calendar.data?.windows ?? []
  const blocks = calendar.data?.blocks ?? []

  const dayStart = (d: string) => istInstant(d, "00:00")
  const blocksOn = (d: string) =>
    blocks.filter((b) => b.start < dayStart(d) + DAY_MS && b.end > dayStart(d))
  const journeysOn = (d: string) =>
    journeys.filter(
      (j) =>
        istDateKey(j.scheduledStart) === d &&
        j.status !== "cancelled" &&
        j.status !== "no_show"
    )

  const dayJourneys = journeysOn(date)
  const dayBlocks = blocksOn(date)
  const weekday = istParts(istInstant(date, "12:00")).weekday
  const hours = windows.filter((w) => w.weekday === weekday)

  const save = async (run: (revision: number) => Promise<ApiResult<unknown>>) => {
    if (!calendar.data || saving) return
    setSaving(true)
    const result = await run(calendar.data.revision)
    await Promise.all([calendar.reload(), refresh()])
    setSaving(false)
    if (!result.ok) showAlert("Calendar not changed", result.message)
  }

  /** Saves one day; `null` = not working that day. Other days stay as they are. */
  const setDay = (day: number, next: { start: number; end: number } | null) =>
    save((revision) =>
      setSchedule(
        [
          ...windows.filter((w) => w.weekday !== day),
          ...(next ? [{ weekday: day, ...next }] : []),
        ],
        revision
      )
    )

  const setHours = (w: WorkWindow, start: number, end: number) => {
    // Same or earlier end = the shift finishes the next day.
    const finish = end <= start ? end + DAY_MIN : end
    void setDay(w.weekday, { start, end: finish })
  }

  const confirmBlock = () => {
    if (dayJourneys.length > 0) {
      showAlert(
        "You have a journey that day",
        "Booked journeys cannot be removed by blocking. Contact the NGO to change them."
      )
      return
    }
    showAlert(
      `Block ${formatIstDate(istInstant(date, "12:00"))}?`,
      "Users can't book you that day. You can open the day again from this calendar.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block Day",
          style: "destructive",
          onPress: () =>
            save((revision) =>
              blockTime(dayStart(date), dayStart(date) + DAY_MS, revision)
            ),
        },
      ]
    )
  }

  const confirmUnblock = () => {
    // A block is removed whole, so name every day it covers.
    const first = formatIstDate(Math.min(...dayBlocks.map((b) => b.start)))
    const last = formatIstDate(Math.max(...dayBlocks.map((b) => b.end)) - 1)
    showAlert(
      first === last ? `Open ${first}?` : `Open ${first} to ${last}?`,
      first === last
        ? "Users can book you again in your working hours that day."
        : "These days were blocked together, so all of them open again. Users can book you in your working hours.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: first === last ? "Open Day" : "Open Days",
          onPress: () =>
            save((revision) =>
              unblockTime(
                dayBlocks.map((b) => b.id),
                revision
              )
            ),
        },
      ]
    )
  }

  return (
    <RiderScreen>
      <Text style={styles.heading} accessibilityRole="header">
        Calendar
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
        {dates.map((d) => {
          const p = istParts(istInstant(d, "12:00"))
          const active = d === date
          const count = journeysOn(d).length
          const blocked = blocksOn(d).length > 0
          return (
            <PressableArea
              key={d}
              onPress={() => setDate(d)}
              style={[styles.date, active && styles.dateActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${WEEKDAYS[p.weekday]} ${p.day}, ${count} journeys${blocked ? ", blocked" : ""}`}
            >
              <Text style={[styles.dateDay, active && styles.onPrimary]}>{WEEKDAYS[p.weekday]}</Text>
              <Text style={[styles.dateNum, active && styles.onPrimary]}>{p.day}</Text>
              <View
                style={[
                  styles.marker,
                  count > 0 && styles.markerJob,
                  blocked && styles.markerBlocked,
                ]}
              />
            </PressableArea>
          )
        })}
      </ScrollView>

      {calendar.loading ? <ActivityIndicator color={colors.primary} /> : null}
      {calendar.error ? (
        <Card>
          <Text style={styles.muted}>{calendar.error.message}</Text>
          <Button label="Try Again" variant="secondary" onPress={calendar.reload} />
        </Card>
      ) : null}

      {calendar.data ? (
        <View style={styles.between}>
          <View style={styles.flex}>
            <Text style={styles.title}>{formatIstDate(istInstant(date, "12:00"))}</Text>
            <Text style={styles.muted}>
              {dayBlocks.length > 0
                ? `Blocked: no new bookings${dayBlocks[0]!.reason ? ` · ${dayBlocks[0]!.reason}` : ""}`
                : hours.length > 0
                  ? `Working ${hours.map(windowText).join(", ")}`
                  : "Day off"}
            </Text>
          </View>
          {dayBlocks.length === 0 ? (
            <Button
              label="Block Day"
              variant="outline"
              loading={saving}
              onPress={confirmBlock}
            />
          ) : (
            <Button
              label="Open Day"
              variant="outline"
              loading={saving}
              onPress={confirmUnblock}
            />
          )}
        </View>
      ) : null}

      {dayJourneys.length === 0 ? (
        <Card style={styles.center}>
          <CalendarOff size={26} color={colors.mutedForeground} />
          <Text style={styles.muted}>No journeys on this day.</Text>
        </Card>
      ) : (
        dayJourneys.map((j) => <JourneyCard key={j.id} journey={j} />)
      )}

      {calendar.data ? (
        <>
          <Text style={styles.section}>Weekly working hours</Text>
          <Card style={styles.week}>
            {WEEKDAY_NAMES.map((name, day) => {
              const own = windows.filter((w) => w.weekday === day)
              // More than one window can only be set by the NGO: show it as it is.
              const single = own.length === 1 ? own[0]! : null
              return (
                <View key={name} style={[styles.day, day > 0 && styles.divider]}>
                  <View style={styles.dayRow}>
                    <View style={styles.flex}>
                      <Text style={styles.dayName}>{name}</Text>
                      <Text style={styles.muted}>
                        {own.length > 0
                          ? own.map(windowText).join(", ")
                          : "Not working"}
                      </Text>
                    </View>
                    <Switch
                      value={own.length > 0}
                      disabled={saving}
                      onValueChange={(on) =>
                        void setDay(day, on ? { start: 360, end: 1320 } : null)
                      }
                      accessibilityLabel={`Work on ${name}`}
                    />
                  </View>
                  {single ? (
                    <View style={styles.hours}>
                      <View style={styles.flex}>
                        <Select
                          label="From"
                          options={HOURS}
                          labels={{
                            ...HOUR_LABELS,
                            [single.start]: clock(single.start),
                          }}
                          value={String(single.start)}
                          onChange={(v) =>
                            setHours(single, Number(v), single.end % DAY_MIN)
                          }
                        />
                      </View>
                      <View style={styles.flex}>
                        <Select
                          label="To"
                          options={HOURS}
                          labels={{
                            ...HOUR_LABELS,
                            [single.end % DAY_MIN]: clock(single.end),
                          }}
                          value={String(single.end % DAY_MIN)}
                          onChange={(v) => setHours(single, single.start, Number(v))}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              )
            })}
          </Card>
        </>
      ) : null}
      <Text style={styles.muted}>
        Choose the same From and To for 24 hours. Times are in IST.
      </Text>
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  center: { alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  heading: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  title: { fontFamily: fonts.titleSemi, fontSize: 17, color: colors.foreground },
  section: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground, marginTop: 8 },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mutedForeground },
  dates: { gap: 8 },
  date: {
    width: 56,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    gap: 2,
  },
  dateActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateDay: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.mutedForeground },
  dateNum: { fontFamily: fonts.title, fontSize: 18, color: colors.foreground },
  onPrimary: { color: colors.primaryForeground },
  marker: { width: 6, height: 6, borderRadius: 3, backgroundColor: "transparent", marginTop: 2 },
  markerJob: { backgroundColor: colors.success },
  markerBlocked: { backgroundColor: colors.mutedForeground },
  week: { gap: 0, paddingVertical: 4 },
  day: { gap: 8, paddingVertical: 8 },
  dayRow: { flexDirection: "row", alignItems: "center", minHeight: 48 },
  hours: { flexDirection: "row", gap: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  dayName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
}))
