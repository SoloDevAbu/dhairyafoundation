import { router, useLocalSearchParams } from "expo-router"
import { Phone } from "lucide-react-native"
import { ActivityIndicator, Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { BLOOD_STATUS_LABELS, BLOOD_STATUS_TONES } from "@/features/blood/status"
import { formatIstDate, formatIstTime } from "@/features/booking/schedule"
import { NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { getMyBloodRequests, type MyBloodRequest } from "@/services/blood"

const URGENCY_LABELS = {
  critical: "Critical",
  urgent: "Within 24 hrs",
  normal: "Planned",
} as const

/** What the status means for the family, in plain words. */
function statusText(r: MyBloodRequest) {
  switch (r.status) {
    case "open":
      return r.donorsAlerted > 0
        ? `We alerted ${r.donorsAlerted} ${r.donorsAlerted === 1 ? "person" : "people"}. Our team is following up.`
        : "Our team has your request and will contact donors."
    case "in_progress":
      return "Our team is arranging blood for this request."
    case "fulfilled":
      return "Blood was arranged for this request."
    case "cancelled":
      return "This request was cancelled. Call the helpline if you still need blood."
    case "expired":
      return "This request is closed. Call the helpline if you still need blood."
  }
}

/** Your Blood Request: live status of one request, as set by the NGO team. */
export default function BloodRequestScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const userId = useAuth().session?.user.id ?? null
  const { data, error, loading, reload } = useLoad(
    userId ? `${userId}:${id}` : null,
    () => getMyBloodRequests(userId!, id),
    30_000
  )
  const request = data?.[0]

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Your Blood Request"
          subtitle={request ? `#${request.code}` : undefined}
        />
      }
      footer={
        <Button
          label="Call Helpline"
          icon={<Phone size={18} color={colors.primaryForeground} />}
          onPress={() => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)}
        />
      }
    >
      {request ? (
        <>
          <Card>
            <View style={styles.between}>
              <Text style={styles.title}>Status</Text>
              <Badge
                tone={BLOOD_STATUS_TONES[request.status]}
                label={BLOOD_STATUS_LABELS[request.status]}
              />
            </View>
            <Text style={styles.muted}>{statusText(request)}</Text>
            <Text style={styles.muted}>
              Last update: {when(request.updatedAt)}
            </Text>
          </Card>
          <Card>
            <Text style={styles.title}>Request details</Text>
            <Line label="Patient" value={request.patientName} />
            <Line label="Blood group" value={request.bloodGroup} />
            <Line label="Units needed" value={String(request.units)} />
            <Line label="Urgency" value={URGENCY_LABELS[request.urgency]} />
            <Line label="Hospital" value={request.hospitalName} />
            <Line label="Address" value={request.hospitalAddress} />
            <Line label="Sent" value={when(request.createdAt)} />
          </Card>
        </>
      ) : loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Card>
          <Text style={styles.title}>
            {error ? "Couldn't load your request" : "Request not found"}
          </Text>
          <Text style={styles.muted}>
            {error?.message ??
              "This request was not sent from your account. Call the helpline if you need blood."}
          </Text>
          {error ? (
            <Button label="Try Again" variant="secondary" onPress={reload} />
          ) : (
            <Button
              label="Back to Blood"
              variant="secondary"
              onPress={() => router.replace("/blood")}
            />
          )}
        </Card>
      )}
    </ScreenContainer>
  )
}

const when = (iso: string) => {
  const ms = Date.parse(iso)
  return `${formatIstDate(ms)}, ${formatIstTime(ms)}`
}

function Line({ label, value }: { label: string; value: string }) {
  const styles = useStyles()
  return (
    <View style={styles.between}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  between: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  value: {
    flex: 1,
    textAlign: "right",
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
}))
