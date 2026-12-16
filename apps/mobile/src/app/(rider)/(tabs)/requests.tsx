import { BellOff, Power } from "lucide-react-native"
import { Text } from "react-native"

import { Button, Card } from "@/components/ui"
import { useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { ActiveRideCard, RideRequestCard } from "@/features/rider/ride-cards"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Emergency rides offered to this driver, with payout and Accept / Decline. */
export default function RequestsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { onDuty, setOnDuty, requests, active } = useRider()

  return (
    <RiderScreen>
      <Text style={styles.heading} accessibilityRole="header">
        Ride Requests
      </Text>

      {active && <ActiveRideCard />}

      {!onDuty ? (
        <Card style={styles.center}>
          <Power size={28} color={colors.mutedForeground} />
          <Text style={styles.title}>You are off duty</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            Requests only come in while you are on duty.
          </Text>
          <Button
            label="Go On Duty"
            variant="success"
            onPress={() => setOnDuty(true)}
            style={styles.stretch}
          />
        </Card>
      ) : requests.length === 0 ? (
        <Card style={styles.center}>
          <BellOff size={28} color={colors.mutedForeground} />
          <Text style={styles.title}>No new requests</Text>
          <Text style={[styles.muted, styles.textCenter]}>
            When someone nearby needs an ambulance, the ride shows up here.
          </Text>
        </Card>
      ) : (
        requests.map((r) => <RideRequestCard key={r.id} ride={r} full />)
      )}
    </RiderScreen>
  )
}

const useStyles = makeStyles((colors) => ({
  center: { alignItems: "center" },
  textCenter: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  heading: { fontFamily: fonts.title, fontSize: 22, color: colors.foreground },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 17,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
  },
}))
