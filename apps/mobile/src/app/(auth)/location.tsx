import * as Location from "expo-location"
import { router, useLocalSearchParams } from "expo-router"
import {
  ArrowLeft,
  Asterisk,
  Droplet,
  LocateFixed,
  Lock,
  MapPin,
  type LucideIcon,
} from "lucide-react-native"
import { useState } from "react"
import { Alert, Linking, Text, View } from "react-native"

import { ScreenContainer } from "@/components/common"
import { Button, Card, Input, PressableArea } from "@/components/ui"
import { DEFAULT_CITY } from "@/features/auth/register-form"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const benefits: { Icon: LucideIcon; title: string; body: string }[] = [
  {
    Icon: Asterisk,
    title: "Fast Ambulance Pickup",
    body: "Auto-detects your exact street so drivers reach you in minutes.",
  },
  {
    Icon: Droplet,
    title: "Nearby Blood Donor SMS",
    body: `Matches blood requests with verified donors in your city (e.g. ${DEFAULT_CITY}).`,
  },
]

/** Shown right after login / OTP verify: asks for location permission. */
export default function LocationScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { role = "user" } = useLocalSearchParams<{ role?: string }>()

  /** Users go to the map home. Mock: the (rider) dashboard is not built yet. */
  const finish = (message: string) => {
    if (role === "rider") {
      Alert.alert(
        "You're all set",
        `${message}\n\nDriver dashboard comes next.`
      )
      return
    }
    router.replace("/home")
  }
  const [loading, setLoading] = useState(false)
  const [manual, setManual] = useState(false)
  const [city, setCity] = useState(DEFAULT_CITY)
  const [cityError, setCityError] = useState<string>()

  const allow = async () => {
    setLoading(true)
    try {
      const { status, canAskAgain } =
        await Location.requestForegroundPermissionsAsync()
      if (status !== "granted") {
        Alert.alert(
          "Location is off",
          canAskAgain
            ? "Without location we can't find the nearest ambulance. You can allow it or enter your city instead."
            : "Location permission is blocked. Turn it on in Settings, or enter your city instead.",
          [
            { text: "Enter city", onPress: () => setManual(true) },
            canAskAgain
              ? { text: "Try again", onPress: allow }
              : {
                  text: "Open Settings",
                  onPress: () => Linking.openSettings(),
                },
          ]
        )
        return
      }
      if (!(await Location.hasServicesEnabledAsync())) {
        Alert.alert(
          "Turn on GPS",
          "Location permission is allowed, but your phone's GPS is off. Turn it on from the quick settings and try again."
        )
        return
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      })
      let place = ""
      try {
        const [addr] = await Location.reverseGeocodeAsync(pos.coords)
        place = [addr?.district ?? addr?.street, addr?.city]
          .filter(Boolean)
          .join(", ")
      } catch {
        // Address lookup is a nice-to-have; coordinates are enough.
      }
      finish(
        place ? `Location detected: ${place}.` : "Location access is turned on."
      )
    } catch {
      Alert.alert(
        "Couldn't get your location",
        "Please try again, or enter your city manually."
      )
    } finally {
      setLoading(false)
    }
  }

  const saveCity = () => {
    if (city.trim().length < 2) {
      setCityError("Please enter your city.")
      return
    }
    finish(`City set to ${city.trim()}.`)
  }

  return (
    <ScreenContainer>
      <View style={styles.topBar}>
        <PressableArea
          onPress={() => router.back()}
          style={styles.back}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={colors.foreground} />
        </PressableArea>
        <Text style={styles.step}>Step 2 of 2 · Location Access</Text>
        <PressableArea
          onPress={() => finish("You can turn on location later in Profile.")}
          hitSlop={12}
          accessibilityRole="button"
          style={styles.skip}
        >
          <Text style={styles.skipText}>Skip</Text>
        </PressableArea>
      </View>

      <View style={styles.main}>
        <View style={styles.hero}>
          <View style={styles.pin}>
            <MapPin size={30} color={colors.primary} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Turn On Your Location
          </Text>
          <Text style={styles.subtitle}>
            Enable GPS so we can dispatch the nearest ambulance
            {role === "rider"
              ? " requests to you"
              : " and alert blood donors in your city"}
            .
          </Text>
        </View>

        <Card style={styles.list}>
          {benefits.map(({ Icon, title, body }, i) => (
            <View key={title} style={[styles.benefit, i > 0 && styles.divider]}>
              <View style={styles.benefitIcon}>
                <Icon size={16} color={colors.primary} strokeWidth={2.5} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.benefitTitle}>{title}</Text>
                <Text style={styles.benefitBody}>{body}</Text>
              </View>
            </View>
          ))}
        </Card>

        <View style={styles.actions}>
          <Button
            label="Allow Location Access"
            onPress={allow}
            loading={loading}
            icon={<LocateFixed size={18} color={colors.primaryForeground} />}
          />
          {manual ? (
            <Card>
              <Input
                label="Your City"
                required
                value={city}
                onChangeText={(t) => {
                  setCity(t)
                  if (cityError) setCityError(undefined)
                }}
                placeholder={`e.g. ${DEFAULT_CITY}`}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={saveCity}
                error={cityError}
              />
              <Button
                label="Save City"
                variant="secondary"
                onPress={saveCity}
              />
            </Card>
          ) : (
            <Button
              label={`Enter City Manually (e.g. ${DEFAULT_CITY})`}
              variant="secondary"
              onPress={() => setManual(true)}
            />
          )}
        </View>
      </View>

      <View style={styles.privacy}>
        <Lock size={14} color={colors.mutedForeground} />
        <Text style={styles.privacyText}>
          Your location is only used for emergency dispatch & nearby alerts.
        </Text>
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  topBar: { flexDirection: "row", alignItems: "center", gap: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  step: {
    flex: 1,
    textAlign: "center",
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.mutedForeground,
  },
  skip: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  skipText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.primary },
  main: { flex: 1, justifyContent: "center", gap: 24 },
  hero: { alignItems: "center", gap: 10 },
  pin: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  title: {
    fontFamily: fonts.title,
    fontSize: 26,
    color: colors.foreground,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
    textAlign: "center",
    maxWidth: 340,
  },
  list: { gap: 0, paddingVertical: 4 },
  benefit: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  benefitIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  flex: { flex: 1, gap: 2 },
  benefitTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  benefitBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
  },
  actions: { gap: 12 },
  privacy: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  privacyText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.mutedForeground,
    textAlign: "center",
    flexShrink: 1,
  },
}))
