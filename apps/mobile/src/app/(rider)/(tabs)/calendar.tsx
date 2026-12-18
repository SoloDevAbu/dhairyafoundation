import { CalendarOff } from "lucide-react-native"
import { useMemo, useState } from "react"
import { Alert, ScrollView, Text, View } from "react-native"

import { Button, Card, PressableArea, Switch } from "@/components/ui"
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
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/**
 * Driver calendar: confirmed journeys per day, blocked days, weekly working
 * hours. Users can only pick starts inside these hours that are still free.
 */
export default function CalendarScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { journeys, week, setDay, blocks, blockDay, unblock } = useRider()
  const dates = useMemo(() => horizonDates().slice(0, 14), [])
  const [date, setDate] = useState(dates[0]!)

  const dayJourneys = journeys
    .filter((j) => istDateKey(j.start) === date)
    .sort((a, b) => a.start - b.start)
  const block = blocks.find((b) => istDateKey(b.start) === date)
  const weekday = istParts(istInstant(date, "12:00")).weekday
  const hours = week.find((d) => d.weekday === weekday)

  const toggleBlock = () => {
    if (block) {
      unblock(block.id)
      return
    }
    if (dayJourneys.some((j) => j.status !== "cancelled")) {
      Alert.alert(
        "You have a journey that day",
        "Booked journeys cannot be removed by blocking. Contact the NGO to change them."
      )
      return
    }
    blockDay(date)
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
          const count = journeys.filter((j) => istDateKey(j.start) === d).length
          const blocked = blocks.some((b) => istDateKey(b.start) === d)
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

      <View style={styles.between}>
        <View>
          <Text style={styles.title}>{formatIstDate(istInstant(date, "12:00"))}</Text>
          <Text style={styles.muted}>
            {block
              ? "Blocked: no new bookings"
              : hours?.on
                ? `Working ${hours.from} – ${hours.to}`
                : "Day off"}
          </Text>
        </View>
        <Button
          label={block ? "Unblock Day" : "Block Day"}
          variant={block ? "secondary" : "outline"}
          onPress={toggleBlock}
        />
      </View>

      {dayJourneys.length === 0 ? (
        <Card style={styles.center}>
          <CalendarOff size={26} color={colors.mutedForeground} />
          <Text style={styles.muted}>No journeys on this day.</Text>
        </Card>
      ) : (
        dayJourneys.map((j) => <JourneyCard key={j.id} journey={j} />)
      )}

      <Text style={styles.section}>Weekly working hours</Text>
      <Card style={styles.week}>
        {week.map((d, i) => (
          <View key={d.weekday} style={[styles.dayRow, i > 0 && styles.divider]}>
            <View style={styles.flex}>
              <Text style={styles.dayName}>{WEEKDAY_NAMES[d.weekday]}</Text>
              <Text style={styles.muted}>{d.on ? `${d.from} – ${d.to}` : "Not working"}</Text>
            </View>
            <Switch
              value={d.on}
              onValueChange={(on) => setDay(d.weekday, on)}
              accessibilityLabel={`Work on ${WEEKDAY_NAMES[d.weekday]}`}
            />
          </View>
        ))}
      </Card>
      <Text style={styles.muted}>
        Block extra time when you need to travel back. Times are in IST.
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
  dayRow: { flexDirection: "row", alignItems: "center", minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  dayName: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.foreground },
}))
