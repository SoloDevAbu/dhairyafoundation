import { BellOff, Power } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Text } from "react-native"

import { Button, Card, SegmentedControl } from "@/components/ui"
import { InvitationCard } from "@/features/rider/invitation-card"
import { useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Box = "pending" | "awaiting" | "closed"

/** Driver inbox (works without push): Pending · Awaiting user choice · Closed. */
export default function RequestsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const {
    invitations,
    requestsEnabled,
    setRequestsEnabled,
    switching,
    loading,
  } = useRider()
  const [box, setBox] = useState<Box>("pending")

  const pending = invitations.filter((i) => i.status === "pending")
  const awaiting = invitations.filter((i) => i.status === "accepted")
  const closed = invitations.filter((i) => i.status !== "pending" && i.status !== "accepted")
  const list = box === "pending" ? pending : box === "awaiting" ? awaiting : closed

  return (
    <RiderScreen>
      <Text style={styles.heading} accessibilityRole="header">
        Requests
      </Text>
      <Text style={styles.muted}>
        Every verified driver in your city gets the same request. Accept with your
        rate; the user compares and chooses one driver and a time.
      </Text>

      <SegmentedControl<Box>
        options={[
          { value: "pending", label: `New (${pending.length})` },
          { value: "awaiting", label: `Awaiting (${awaiting.length})` },
          { value: "closed", label: "Closed" },
        ]}
        value={box}
        onChange={setBox}
      />

      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : !requestsEnabled && box === "pending" && pending.length === 0 ? (
        <Card style={styles.center}>
          <Power size={28} color={colors.mutedForeground} />
          <Text style={styles.title}>Requests are off</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            Turn requests on to get new ones. Your booked journeys are not affected.
          </Text>
          <Button
            label="Turn Requests On"
            variant="success"
            loading={switching}
            onPress={() => setRequestsEnabled(true)}
            style={styles.stretch}
          />
        </Card>
      ) : list.length === 0 ? (
        <Card style={styles.center}>
          <BellOff size={28} color={colors.mutedForeground} />
          <Text style={styles.title}>
            {box === "pending"
              ? "No new requests"
              : box === "awaiting"
                ? "Nothing waiting"
                : "No closed requests"}
          </Text>
          <Text style={[styles.muted, styles.textCenter]}>
            {box === "pending"
              ? "New requests from your city appear here, even without a notification."
              : box === "awaiting"
                ? "Requests you accept wait here until the user decides."
                : "Requests that were booked, declined or expired are kept here."}
          </Text>
        </Card>
      ) : (
        list.map((i) => <InvitationCard key={i.id} invitation={i} />)
      )}
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  heading: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  title: { fontFamily: fonts.titleSemi, fontSize: 17, color: colors.foreground },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: colors.mutedForeground },
}))
