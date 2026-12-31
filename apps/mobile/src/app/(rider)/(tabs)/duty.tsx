import { router } from "expo-router"
import { BellRing, CircleAlert, Pencil } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Modal, Text, View } from "react-native"

import { FacilityChips } from "@/components/ambulance"
import { AppAlertHost } from "@/components/common"
import { Button, Card, Input, PressableArea } from "@/components/ui"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { inrFromPaise, ratePerKm } from "@/features/booking/fare"
import { BLOCK_TEXT } from "@/features/rider/eligibility"
import { JourneyCard } from "@/features/rider/journey-card"
import { sumFares, todayTrips, useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { updateRate } from "@/services/driver"

/** Driver home: eligibility, your ₹/km card, today's numbers, next journey, new requests. */
export default function DutyScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const {
    card,
    trips,
    loading,
    refresh,
    journeys,
    activeJourney,
    pendingCount,
    eligibility,
  } = useRider()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const rate = card?.ratePaisePerKm ?? null

  const today = todayTrips(trips)
  const blocks = (eligibility?.blocking ?? []).flatMap((c) => BLOCK_TEXT[c] ?? [])
  const next = journeys.find((j) => j.status === "confirmed")

  const saveRate = async () => {
    const rupees = Number(draft)
    if (!Number.isFinite(rupees) || rupees <= 0 || !/^\d+(\.\d{1,2})?$/.test(draft.trim())) {
      showAlert("Invalid rate", "Enter a positive amount per km, up to 2 decimals.")
      return
    }
    setSaving(true)
    const result = await updateRate(Math.round(rupees * 100))
    await refresh()
    setSaving(false)
    if (!result.ok) {
      showAlert("Rate not saved", result.message)
      return
    }
    setEditing(false)
  }

  return (
    <RiderScreen>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}

      {blocks.map((b) => (
        <View key={b.text} style={styles.block}>
          <CircleAlert size={18} color={colors.destructive} />
          <Text style={styles.blockText}>{b.text}</Text>
        </View>
      ))}
      {blocks.some((b) => b.fix === "hours") ? (
        <Button
          label="Set Working Hours"
          variant="outline"
          onPress={() => router.navigate("/calendar")}
        />
      ) : null}
      {blocks.some((b) => b.fix === "dues") ? (
        <Button
          label="Pay Commission"
          variant="outline"
          onPress={() => router.push("/pay-commission")}
        />
      ) : null}
      {blocks.some((b) => b.fix === "application") ? (
        <Button
          label="Open My Application"
          variant="outline"
          onPress={() => router.push("/rider-verification")}
        />
      ) : null}

      <View style={styles.rateCard}>
        <View style={styles.between}>
          <Text style={styles.overline}>YOUR AMBULANCE CARD</Text>
          {card?.category ? (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{CATEGORY_LABELS[card.category]}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.between}>
          <View>
            <Text style={styles.small}>Your rate</Text>
            <Text style={styles.rate}>{rate === null ? "Not set" : ratePerKm(rate)}</Text>
          </View>
          <PressableArea
            onPress={() => {
              setDraft(rate === null ? "" : String(rate / 100))
              setEditing(true)
            }}
            style={styles.edit}
            accessibilityRole="button"
            accessibilityLabel="Change your rate per km"
          >
            <Pencil size={16} color={colors.primary} />
            <Text style={styles.editText}>Change</Text>
          </PressableArea>
        </View>
        {card && card.facilities.length > 0 ? (
          <FacilityChips facilities={card.facilities} />
        ) : null}
        <Text style={styles.muted}>
          Users see this card with your photo and rating. Estimate = trip km × your
          rate. No base fare. Rate changes apply to new acceptances only.
        </Text>
      </View>

      <View style={styles.row}>
        <Card style={styles.stat}>
          <Text style={styles.small}>Today&apos;s fares</Text>
          <Text style={styles.statGreen}>{inrFromPaise(sumFares(today))}</Text>
          <Text style={styles.muted}>
            {today.length} trip{today.length === 1 ? "" : "s"}
          </Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={styles.small}>NGO dues</Text>
          <Text style={styles.statValue}>{eligibility ? inrFromPaise(eligibility.duesPaise) : "—"}</Text>
          <Text style={styles.muted}>
            {eligibility
              ? `${eligibility.unpaidCashRides} of ${eligibility.maxUnpaidCashRides} unpaid cash trips`
              : "Commission"}
          </Text>
        </Card>
      </View>

      {pendingCount > 0 ? (
        <PressableArea
          onPress={() => router.navigate("/requests")}
          style={styles.inbox}
          accessibilityRole="button"
        >
          <BellRing size={22} color={colors.primaryForeground} />
          <View style={styles.flex}>
            <Text style={styles.inboxTitle}>
              {pendingCount} new request{pendingCount === 1 ? "" : "s"}
            </Text>
            <Text style={styles.inboxText}>Accept with your rate. The user picks a time.</Text>
          </View>
        </PressableArea>
      ) : null}

      {activeJourney ? (
        <>
          <Text style={styles.section}>Live journey</Text>
          <JourneyCard journey={activeJourney} />
        </>
      ) : next ? (
        <>
          <Text style={styles.section}>Next journey</Text>
          <JourneyCard journey={next} />
        </>
      ) : (
        <Card style={styles.center}>
          <Text style={styles.title}>
            {loading ? "Checking your journeys…" : "No journeys booked"}
          </Text>
          <Text style={[styles.muted, styles.textCenter]}>
            When a user chooses you, the journey appears here and in Calendar.
          </Text>
        </Card>
      )}

      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.title}>Your rate per km</Text>
            <Input
              label="₹ per km"
              value={draft}
              onChangeText={setDraft}
              keyboardType="decimal-pad"
              mono
              autoFocus
            />
            <Text style={styles.muted}>
              Requests you already accepted keep the old rate.
            </Text>
            <View style={styles.row}>
              <Button label="Cancel" variant="secondary" onPress={() => setEditing(false)} style={styles.flex} />
              <Button label="Save" loading={saving} onPress={saveRate} style={styles.flex} />
            </View>
          </View>
        </View>
        <AppAlertHost />
      </Modal>
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 12 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  title: { fontFamily: fonts.titleSemi, fontSize: 17, color: colors.foreground },
  section: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground, marginTop: 4 },
  muted: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.mutedForeground },
  small: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.mutedForeground },
  block: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
  },
  blockText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.destructive },
  rateCard: {
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.card,
  },
  overline: { fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 0.4, color: colors.primary },
  tag: { backgroundColor: colors.secondary, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontFamily: fonts.bodySemi, fontSize: 11, color: colors.primary },
  rate: { fontFamily: fonts.mono, fontSize: 28, color: colors.primary },
  edit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.primary },
  stat: { flex: 1, gap: 4 },
  statGreen: { fontFamily: fonts.mono, fontSize: 20, color: colors.successText },
  statValue: { fontFamily: fonts.mono, fontSize: 20, color: colors.foreground },
  inbox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
  inboxTitle: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.primaryForeground },
  inboxText: { fontFamily: fonts.body, fontSize: 13, color: colors.primaryForeground },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: 20 },
  dialog: { gap: 14, padding: 20, borderRadius: radius.lg, backgroundColor: colors.card },
}))
