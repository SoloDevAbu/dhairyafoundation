import { router } from "expo-router"
import { StatusBar } from "expo-status-bar"
import type { ReactNode } from "react"
import {
  Alert,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { PressableArea } from "@/components/ui"
import {
  MOCK_RIDER,
  SHORT_TYPE,
  useRider,
} from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/**
 * Dark driver bar on every driver tab: initials (tap → Settings),
 * name, vehicle · type, and the On Duty / Off Duty switch.
 */
export function RiderHeader() {
  const styles = useStyles()
  const { onDuty, setOnDuty, active } = useRider()
  const initials = MOCK_RIDER.name
    .split(" ")
    .map((p) => p[0])
    .join("")

  const toggleDuty = () => {
    if (onDuty && active) {
      Alert.alert(
        "Finish your ride first",
        "You can go off duty after the current ride is complete."
      )
      return
    }
    if (!onDuty) {
      setOnDuty(true)
      return
    }
    Alert.alert("Go off duty?", "You will stop getting new emergency rides.", [
      { text: "Stay On Duty", style: "cancel" },
      { text: "Go Off Duty", onPress: () => setOnDuty(false) },
    ])
  }

  return (
    <View style={styles.bar}>
      <StatusBar style="light" />
      <PressableArea
        onPress={() => router.navigate("/driver-settings")}
        style={styles.avatar}
        accessibilityRole="button"
        accessibilityLabel="Open settings"
      >
        <Text style={styles.initials}>{initials}</Text>
      </PressableArea>
      <View style={styles.flex}>
        <Text style={styles.name} accessibilityRole="header">
          {MOCK_RIDER.name}
        </Text>
        <Text style={styles.sub}>
          {MOCK_RIDER.vehicleNumber} · {SHORT_TYPE[MOCK_RIDER.type]}
        </Text>
      </View>
      <PressableArea
        onPress={toggleDuty}
        style={[styles.duty, !onDuty && styles.dutyOff]}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityState={{ checked: onDuty }}
        accessibilityLabel="On duty"
      >
        <View style={[styles.dot, !onDuty && styles.dotOff]} />
        <Text style={styles.dutyText}>{onDuty ? "ON DUTY" : "OFF DUTY"}</Text>
      </PressableArea>
    </View>
  )
}

/** Driver tab screen: dark header (status bar included) + scrolling content. */
export function RiderScreen({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const margin = width >= 600 ? 24 : 16
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <RiderHeader />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingHorizontal: margin }]}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.inverse },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingVertical: 16,
    gap: 12,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.inverse,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    fontFamily: fonts.titleSemi,
    fontSize: 15,
    color: colors.primaryForeground,
  },
  name: {
    fontFamily: fonts.titleSemi,
    fontSize: 17,
    color: colors.inverseForeground,
  },
  sub: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.inverseForeground,
    opacity: 0.8,
  },
  duty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.successSolid,
  },
  dutyOff: { backgroundColor: "rgba(255,255,255,0.18)" },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primaryForeground,
  },
  dotOff: { opacity: 0.5 },
  dutyText: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.primaryForeground,
  },
}))
