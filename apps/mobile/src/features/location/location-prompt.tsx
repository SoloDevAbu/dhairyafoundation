import * as Location from "expo-location"
import { Leaf, Lock, MapPinOff, Sparkle } from "lucide-react-native"
import { useCallback, useEffect, useRef, useState } from "react"
import { AppState, Linking, Modal, Text, View } from "react-native"
import Animated, { SlideInDown } from "react-native-reanimated"

import { AppAlertHost } from "@/components/common"
import { Button, Input, PressableArea } from "@/components/ui"
import { DEFAULT_CITY } from "@/features/auth/register-form"
import { showAlert } from "@/lib/app-alert"
import { fonts, motion, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = {
  role: "user" | "rider"
  /** Location is on: permission granted and GPS on. */
  onGranted?: () => void
  /** The person typed their city instead. */
  onManual?: (city: string) => void
}

/**
 * Pop-up over the signed-in app (user and driver) whenever location permission is off.
 * Checks again when the app comes back from the phone's Settings.
 */
export function LocationPrompt({ role, onGranted, onManual }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const [manual, setManual] = useState(false)
  const [city, setCity] = useState(DEFAULT_CITY)
  const [cityError, setCityError] = useState<string>()
  // "Select location manually" hides the pop-up for this session.
  const dismissed = useRef(false)
  const wasGranted = useRef<boolean | null>(null)

  const check = useCallback(async () => {
    try {
      const { status } = await Location.getForegroundPermissionsAsync()
      const granted = status === "granted"
      // Allowed from the phone's Settings while the app was in the background.
      if (granted && wasGranted.current === false) onGranted?.()
      wasGranted.current = granted
      setVisible(!granted && !dismissed.current)
    } catch {
      // Can't read the permission: don't block the app.
    }
  }, [onGranted])

  useEffect(() => {
    check()
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check()
    })
    return () => sub.remove()
  }, [check])

  const enable = async () => {
    setLoading(true)
    try {
      const { status, canAskAgain } =
        await Location.requestForegroundPermissionsAsync()
      if (status !== "granted") {
        if (!canAskAgain) {
          showAlert(
            "Location is blocked",
            "Turn on location for DHAIRYA HELPLINE in your phone's Settings.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: () => Linking.openSettings() },
            ]
          )
        }
        return
      }
      wasGranted.current = true
      if (!(await Location.hasServicesEnabledAsync())) {
        try {
          // Android shows its own "Turn on location" dialog.
          await Location.enableNetworkProviderAsync()
        } catch {
          showAlert(
            "Turn on GPS",
            "Location permission is allowed, but your phone's GPS is off. Turn it on from the quick settings."
          )
        }
      }
      setVisible(false)
      onGranted?.()
    } catch {
      showAlert("Couldn't turn on location", "Please try again.")
    } finally {
      setLoading(false)
    }
  }

  const saveCity = () => {
    const value = city.trim()
    if (value.length < 2) {
      setCityError("Please enter your city.")
      return
    }
    dismissed.current = true
    setVisible(false)
    setManual(false)
    onManual?.(value)
  }

  const body =
    role === "rider"
      ? "Please enable location permission so we can send you nearby emergency ride requests."
      : "Please enable location permission so we can send the nearest ambulance and alert blood donors near you."

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => setManual(false)}
    >
      <View style={styles.backdrop}>
        {/* Backdrop fades in (Modal); the card slides up to the middle. */}
        <Animated.View
          entering={SlideInDown.duration(motion.base)}
          style={styles.card}
          accessibilityViewIsModal
          accessibilityLabel="Location permission is not enabled"
        >
          <View
            style={styles.art}
            importantForAccessibility="no-hide-descendants"
          >
            <Leaf
              size={34}
              color={colors.successText}
              style={styles.leaf}
              fill={colors.successSoft}
            />
            <View style={styles.phone}>
              <MapPinOff size={30} color={colors.primary} strokeWidth={2.4} />
            </View>
            <View style={styles.lock}>
              <Lock size={20} color={colors.foreground} strokeWidth={2.4} />
            </View>
            <Sparkle size={16} color={colors.warning} style={styles.spark} />
          </View>

          <Text style={styles.title} accessibilityRole="header">
            Location permission is not enabled
          </Text>
          <Text style={styles.body}>{body}</Text>

          {manual ? (
            <View style={styles.manual}>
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
              <Button label="Save City" onPress={saveCity} />
              <PressableArea
                onPress={() => setManual(false)}
                style={styles.link}
                accessibilityRole="button"
              >
                <Text style={styles.linkText}>Back</Text>
              </PressableArea>
            </View>
          ) : (
            <View style={styles.actions}>
              <Button
                label="Enable Location"
                onPress={enable}
                loading={loading}
              />
              <PressableArea
                onPress={() => setManual(true)}
                style={styles.link}
                accessibilityRole="button"
              >
                <Text style={styles.linkText}>Select location manually</Text>
              </PressableArea>
            </View>
          )}
        </Animated.View>
      </View>
      <AppAlertHost />
    </Modal>
  )
}

const useStyles = makeStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 18,
    alignItems: "stretch",
    gap: 10,
  },
  art: {
    alignSelf: "center",
    width: 140,
    height: 104,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  phone: {
    width: 58,
    height: 92,
    borderRadius: 12,
    borderWidth: 4,
    borderColor: colors.primary,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  lock: {
    position: "absolute",
    right: 22,
    bottom: 2,
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.blush,
    borderWidth: 2,
    borderColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  leaf: { position: "absolute", left: 18, bottom: 4 },
  spark: { position: "absolute", right: 30, top: 6 },
  title: {
    fontFamily: fonts.title,
    fontSize: 21,
    lineHeight: 28,
    color: colors.foreground,
    textAlign: "center",
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.mutedForeground,
    textAlign: "center",
    marginBottom: 8,
  },
  actions: { gap: 4 },
  manual: { gap: 10 },
  link: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  linkText: {
    fontFamily: fonts.bodySemi,
    fontSize: 16,
    color: colors.primary,
  },
}))
