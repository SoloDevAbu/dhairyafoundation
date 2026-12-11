import { router } from "expo-router"
import { Ambulance, PhoneCall, Share2, Siren } from "lucide-react-native"
import { Alert, Linking, Share, Text, View } from "react-native"

import {
  callSos,
  ScreenContainer,
  SOS_NUMBER,
  TabHeader,
} from "@/components/common"
import { Button, Card, PressableArea } from "@/components/ui"
import { useTrip } from "@/features/ambulance/trip-context"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const TIPS = [
  "Stay calm and keep the patient still unless the place is unsafe.",
  "If they are not breathing, start chest compressions (CPR) until help arrives.",
  "Press firmly on any heavy bleeding with a clean cloth.",
  "Keep the phone line free so the driver can reach you.",
]

/** SOS tab: one-tap emergency calls, instant booking and location sharing. */
export default function SosScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { pickup, state, nearby, request } = useTrip()
  const busy = state.status !== "idle" && state.status !== "no_rider_available"

  const bookNow = () => {
    if (!busy) request()
    router.navigate("/trip")
  }

  const shareLocation = async () => {
    if (!pickup) {
      Alert.alert("Location not ready", "Please try again in a moment.")
      return
    }
    const { latitude, longitude } = pickup.coords
    const link = `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`
    try {
      await Share.share({
        message: `EMERGENCY: I need help. My location: ${pickup.label} ${link}`,
      })
    } catch {
      Alert.alert("Couldn't open share", link)
    }
  }

  return (
    <ScreenContainer inTabs>
      <TabHeader
        title="Emergency SOS"
        subtitle="Use these only in a real emergency."
      />

      <PressableArea
        onPress={callSos}
        style={styles.big}
        accessibilityRole="button"
        accessibilityLabel={`Call ${SOS_NUMBER} emergency ambulance`}
      >
        <Siren size={40} color={colors.primaryForeground} />
        <Text style={styles.bigTitle}>Call {SOS_NUMBER}</Text>
        <Text style={styles.bigSub}>Government emergency ambulance</Text>
      </PressableArea>

      <Card>
        <Button
          label={busy ? "View My Ambulance" : "Book Nearest Ambulance Now"}
          onPress={bookNow}
          disabled={!busy && nearby.available === 0}
          icon={<Ambulance size={18} color={colors.primaryForeground} />}
        />
        <Button
          label={`Call Helpline ${NGO_HELPLINE}`}
          variant="secondary"
          onPress={() => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)}
          icon={<PhoneCall size={16} color={colors.foreground} />}
        />
        <Button
          label="Share My Location"
          variant="outline"
          onPress={shareLocation}
          icon={<Share2 size={16} color={colors.primary} />}
        />
        {pickup && (
          <Text style={styles.small}>Current location: {pickup.label}</Text>
        )}
      </Card>

      <View style={styles.group}>
        <Text style={styles.section}>Until help arrives</Text>
        <Card style={styles.tips}>
          {TIPS.map((tip, i) => (
            <View key={tip} style={styles.tip}>
              <Text style={styles.num}>{i + 1}</Text>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </Card>
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  big: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 28,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
  bigTitle: {
    fontFamily: fonts.title,
    fontSize: 30,
    color: colors.primaryForeground,
  },
  bigSub: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.primaryForeground,
    opacity: 0.9,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
    textAlign: "center",
  },
  group: { gap: 10 },
  section: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  tips: { gap: 12 },
  tip: { flexDirection: "row", gap: 10 },
  num: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.secondary,
    color: colors.primary,
    textAlign: "center",
    lineHeight: 22,
    fontFamily: fonts.bodySemi,
    fontSize: 12,
  },
  tipText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
}))
