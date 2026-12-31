import { useState } from "react"
import { Text, View } from "react-native"

import { Button, Card } from "@/components/ui"
import { inrFromPaise } from "@/features/booking/fare"
import type { BookingExtras } from "@/features/booking/types"
import { showAlert } from "@/lib/app-alert"
import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"
import { respondFareChange } from "@/services/ambulance"

/** The driver asked for a different fare: the passenger approves or rejects it. */
export function FareChangeCard({
  change,
  currentPaise,
  onDone,
}: {
  change: NonNullable<BookingExtras["fareChange"]>
  currentPaise: number
  onDone: () => Promise<unknown>
}) {
  const styles = useStyles()
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null)

  const answer = async (decision: "approved" | "rejected") => {
    setBusy(decision)
    const result = await respondFareChange(change.id, decision)
    await onDone()
    setBusy(null)
    if (!result.ok) showAlert("Not saved", result.message)
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.title}>Driver asked to change the fare</Text>
      <Text style={styles.body}>
        From {inrFromPaise(currentPaise)} to{" "}
        <Text style={styles.strong}>{inrFromPaise(change.proposedPaise)}</Text>.
        Reason: {change.reason}
      </Text>
      <View style={styles.row}>
        <Button
          label="Reject"
          variant="secondary"
          loading={busy === "rejected"}
          disabled={busy !== null}
          onPress={() => answer("rejected")}
          style={styles.flex}
        />
        <Button
          label="Approve"
          loading={busy === "approved"}
          disabled={busy !== null}
          onPress={() => answer("approved")}
          style={styles.flex}
        />
      </View>
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  card: { borderColor: colors.primary },
  row: { flexDirection: "row", gap: 8 },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  strong: { fontFamily: fonts.bodySemi, color: colors.foreground },
}))
