import type { BloodGroup } from "@workspace/shared/constants"
import { router, useLocalSearchParams } from "expo-router"
import { Check, Clock, MessageCircle, Phone } from "lucide-react-native"
import { Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Avatar, Badge, Button, Card } from "@/components/ui"
import {
  type AcceptedDonor,
  findBloodRequest,
  mockRequestFrom,
  type MyBloodRequest,
} from "@/features/blood/mock-blood-requests"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Params = {
  id: string
  patient?: string
  group?: BloodGroup
  units?: string
  hospital?: string
  donors?: string
}

/** Known mock request, or one just sent from the Blood tab (passed as params). */
function useRequest(p: Params): MyBloodRequest | undefined {
  const known = findBloodRequest(p.id)
  if (known || !p.patient || !p.group) return known
  return mockRequestFrom({
    id: p.id,
    patientName: p.patient,
    bloodGroup: p.group,
    units: Number(p.units) || 1,
    hospital: p.hospital ?? "",
    donorsAlerted: Number(p.donors) || 0,
  })
}

/**
 * Your Blood Request: the requester sees donors who tapped "Yes, I Can Donate",
 * can call / WhatsApp them, and sees how many units are matched. Mock data.
 */
export default function BloodRequestScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const params = useLocalSearchParams<Params>()
  const request = useRequest(params)
  const goHome = () => router.replace("/home")
  const footer = (
    <Button label="Back to App Home" variant="outline" onPress={goHome} />
  )

  if (!request) {
    return (
      <ScreenContainer
        header={<ScreenHeader title="Your Blood Request" />}
        footer={footer}
      >
        <Card>
          <Text style={styles.title}>Request not found</Text>
          <Text style={styles.muted}>
            This request is closed or the ID is wrong. Call the helpline if you
            still need blood.
          </Text>
        </Card>
      </ScreenContainer>
    )
  }

  const count = request.accepted.length
  const first = request.accepted[0]

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Your Blood Request"
          subtitle={`#${request.id} · ${request.patientName}`}
          right={
            count > 0 ? (
              <Badge tone="success" label={`${count} Accepted`} />
            ) : undefined
          }
        />
      }
      footer={footer}
    >
      {first ? (
        <View style={styles.banner} accessibilityRole="summary">
          <View style={styles.bannerIcon}>
            <Check size={18} color={colors.primaryForeground} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.bannerTitle}>Donor Accepted Your Request!</Text>
            <Text style={styles.bannerText}>
              {count > 1 ? `${count} donors tapped ` : `${first.name} tapped `}
              <Text style={styles.bold}>Yes, I Can Donate</Text>.
            </Text>
          </View>
        </View>
      ) : (
        <Waiting request={request} />
      )}

      {request.accepted.map((d) => (
        <DonorCard key={d.id} donor={d} />
      ))}

      <UnitsProgress matched={count} units={request.units} />
    </ScreenContainer>
  )
}

function Waiting({ request }: { request: MyBloodRequest }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Card>
      <View style={styles.row}>
        <Clock size={20} color={colors.primary} />
        <Text style={styles.title}>Waiting for donors</Text>
      </View>
      <Text style={styles.muted}>
        We sent an SMS to {request.donorsAlerted} nearby {request.bloodGroup}{" "}
        donors. Donors who can help will appear here.
      </Text>
    </Card>
  )
}

function DonorCard({ donor }: { donor: AcceptedDonor }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const firstName = donor.name.split(" ")[0]
  const whatsapp = `https://wa.me/${donor.phoneE164.replace("+", "")}`
  return (
    <Card>
      <View style={styles.row}>
        <Avatar name={donor.name} size={44} />
        <View style={styles.flex}>
          <View style={styles.row}>
            <Text style={styles.name}>{donor.name}</Text>
            <Badge label={donor.bloodGroup} />
          </View>
          <Text style={styles.muted}>
            {donor.distanceKm} km away · {donor.area}, {donor.city}
          </Text>
        </View>
      </View>

      <View style={styles.status}>
        <Text style={styles.statusLabel}>Status</Text>
        <Text style={styles.statusValue}>{donor.status}</Text>
      </View>

      <View style={styles.actions}>
        <Button
          label={`Call ${firstName}`}
          icon={<Phone size={18} color={colors.primaryForeground} />}
          onPress={() => Linking.openURL(`tel:${donor.phoneE164}`)}
          style={styles.flex}
        />
        <Button
          label="WhatsApp"
          variant="secondary"
          icon={<MessageCircle size={18} color={colors.foreground} />}
          onPress={() => Linking.openURL(whatsapp)}
          style={styles.flex}
        />
      </View>
    </Card>
  )
}

function UnitsProgress({ matched, units }: { matched: number; units: number }) {
  const styles = useStyles()
  const done = Math.min(matched, units)
  return (
    <Card>
      <View
        style={styles.progressTop}
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: units, now: done }}
        accessibilityLabel="Units matched"
      >
        <Text style={styles.name}>Units Progress</Text>
        <Text style={styles.progressCount}>
          {done} / {units} Units Matched
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(done / units) * 100}%` }]} />
      </View>
      <Text style={styles.small}>
        Only donors who tap <Text style={styles.bold}>Yes, I Can Donate</Text>{" "}
        appear here. Unavailable donors are never shown.
      </Text>
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  bold: { fontFamily: fonts.bodySemi },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  name: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSoft,
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.successText,
  },
  bannerText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.successText,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
  },
  statusLabel: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  statusValue: {
    flex: 1,
    textAlign: "right",
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.successText,
  },
  actions: { flexDirection: "row", gap: 8 },
  progressTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  progressCount: {
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.primary,
  },
  track: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
  },
}))
