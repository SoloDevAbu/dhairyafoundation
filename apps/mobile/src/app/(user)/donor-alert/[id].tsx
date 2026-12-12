import { router, useLocalSearchParams } from "expo-router"
import {
  CircleCheck,
  Hospital,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
} from "lucide-react-native"
import { useState } from "react"
import { Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import {
  type DonorAlert,
  findDonorAlert,
} from "@/features/blood/mock-donor-alerts"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Response = "pending" | "accepted" | "declined"

/**
 * Nearby Donor Alert: what a matching donor sees after tapping the SMS link
 * (deep link `dhairya://donor-alert/<request id>`). Mock data for now.
 */
export default function DonorAlertScreen() {
  const styles = useStyles()
  const { id } = useLocalSearchParams<{ id: string }>()
  const alert = findDonorAlert(id)
  const [response, setResponse] = useState<Response>("pending")

  const goHome = () => router.replace("/home")

  if (!alert) {
    return (
      <ScreenContainer
        header={<ScreenHeader title="Nearby Donor Alert" />}
        footer={
          <Button label="Back to App Home" variant="outline" onPress={goHome} />
        }
      >
        <Card>
          <Text style={styles.title}>Request not found</Text>
          <Text style={styles.muted}>
            This blood request is closed or the link is no longer valid. Thank
            you for being ready to help.
          </Text>
        </Card>
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Nearby Donor Alert"
          subtitle={`SMS sent to ${alert.city} ${alert.bloodGroup} donors`}
          right={<Badge label={`${alert.bloodGroup} Urgent`} />}
        />
      }
      footer={
        <Button label="Back to App Home" variant="outline" onPress={goHome} />
      }
    >
      <SmsPreview alert={alert} />

      <Card>
        <View style={styles.topRow}>
          <Badge label={`${alert.distanceKm} km from you`} />
          <Text style={styles.reqId}>#{alert.id}</Text>
        </View>

        <View style={styles.gap4}>
          <Text style={styles.title} accessibilityRole="header">
            {alert.patientName} needs {alert.bloodGroup} Blood
          </Text>
          <Text style={styles.muted}>
            {alert.units} Unit{alert.units > 1 ? "s" : ""} ·{" "}
            {alert.urgencyLabel}
          </Text>
        </View>

        <HospitalBox alert={alert} />

        {response === "pending" && (
          <View style={styles.gap8}>
            <Button
              label="Yes, I Can Donate"
              variant="success"
              onPress={() => setResponse("accepted")}
            />
            <Button
              label="Not Available Right Now"
              variant="secondary"
              onPress={() => setResponse("declined")}
            />
          </View>
        )}
      </Card>

      {response === "accepted" && (
        <Accepted alert={alert} onUndo={() => setResponse("pending")} />
      )}
      {response === "declined" && (
        <Declined onUndo={() => setResponse("pending")} />
      )}
    </ScreenContainer>
  )
}

function SmsPreview({ alert }: { alert: DonorAlert }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View
      style={styles.sms}
      accessible
      accessibilityLabel={`SMS alert sent to ${alert.donorsAlerted} donors`}
    >
      <View style={styles.smsTop}>
        <View style={styles.smsLabelRow}>
          <MessageSquare size={14} color={colors.inverseForeground} />
          <Text style={styles.smsLabel}>
            SMS Alert Sent to {alert.donorsAlerted} Donors
          </Text>
        </View>
        <Text style={styles.smsTime}>{alert.sentAgo}</Text>
      </View>
      <Text style={styles.smsBody}>
        <Text style={styles.smsBold}>DHAIRYA HELPLINE URGENT: </Text>
        {alert.patientName} needs{" "}
        <Text style={styles.smsBold}>
          {alert.units} unit{alert.units > 1 ? "s" : ""} {alert.bloodGroup}{" "}
          blood
        </Text>{" "}
        at {alert.hospital}, {alert.city}. Can you donate? Tap link to respond.
      </Text>
    </View>
  )
}

function HospitalBox({ alert }: { alert: DonorAlert }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.hospital}>
      <View style={styles.iconRow}>
        <Hospital size={16} color={colors.primary} />
        <Text style={styles.hospitalName}>{alert.hospital}</Text>
      </View>
      <View style={styles.iconRow}>
        <MapPin size={16} color={colors.mutedForeground} />
        <Text style={styles.muted}>
          {alert.area}, {alert.city}
        </Text>
      </View>
    </View>
  )
}

function Accepted({
  alert,
  onUndo,
}: {
  alert: DonorAlert
  onUndo: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${alert.lat},${alert.lng}`
  return (
    <Card>
      <View style={styles.iconRow}>
        <CircleCheck size={22} color={colors.success} />
        <Text style={styles.title}>Thank you for stepping up!</Text>
      </View>
      <Text style={styles.muted}>
        The family has been told you are coming. Please reach {alert.hospital}{" "}
        soon and carry a photo ID.
      </Text>
      <View style={styles.gap8}>
        <Button
          label="Get Directions"
          icon={<Navigation size={18} color={colors.primaryForeground} />}
          onPress={() => Linking.openURL(directions)}
        />
        <Button
          label="Call Requester"
          variant="outline"
          icon={<Phone size={18} color={colors.primary} />}
          onPress={() => Linking.openURL(`tel:${alert.contactPhoneE164}`)}
        />
        <Button label="I can't make it" variant="ghost" onPress={onUndo} />
      </View>
    </Card>
  )
}

function Declined({ onUndo }: { onUndo: () => void }) {
  const styles = useStyles()
  return (
    <Card>
      <Text style={styles.title}>Thanks for letting us know</Text>
      <Text style={styles.muted}>
        We will keep alerting other nearby donors. You will still get future
        requests for your blood group.
      </Text>
      <Button label="Change my response" variant="ghost" onPress={onUndo} />
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  gap4: { gap: 4 },
  gap8: { gap: 8 },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 20,
    color: colors.foreground,
    flexShrink: 1,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reqId: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  sms: {
    backgroundColor: colors.inverse,
    borderRadius: radius.lg,
    padding: 16,
    gap: 8,
  },
  smsTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  smsLabelRow: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  smsLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.inverseForeground,
  },
  smsTime: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.inverseForeground,
  },
  smsBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inverseForeground,
  },
  smsBold: { fontFamily: fonts.bodySemi },
  hospital: {
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  hospitalName: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
    flexShrink: 1,
  },
}))
