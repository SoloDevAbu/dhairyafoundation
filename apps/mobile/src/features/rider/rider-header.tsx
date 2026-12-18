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
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { MOCK_RIDER, useRider } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/**
 * Dark driver bar on every driver tab: initials (tap → Settings),
 * name, vehicle · category, and the Requests on / off switch (V2 opt-in to
 * city invitations; confirmed journeys stay either way).
 */
export function RiderHeader() {
  const styles = useStyles()
  const { requestsEnabled: onDuty, setRequestsEnabled: setOnDuty } = useRider()
  const initials = MOCK_RIDER.name
    .split(" ")
    .map((p) => p[0])
    .join("")

  const toggleDuty = () => {
    if (!onDuty) {
      setOnDuty(true)
      return
    }
    Alert.alert(
      "Stop new requests?",
      "You will not get new requests and open interest is withdrawn. Your confirmed journeys stay.",
      [
        { text: "Keep On", style: "cancel" },
        { text: "Turn Off", onPress: () => setOnDuty(false) },
      ]
    )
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
          {MOCK_RIDER.vehicleNumber} · {CATEGORY_LABELS[MOCK_RIDER.category]}
        </Text>
      </View>
      <PressableArea
        onPress={toggleDuty}
        style={[styles.duty, !onDuty && styles.dutyOff]}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityState={{ checked: onDuty }}
        accessibilityLabel="Receive new requests"
      >
        <View style={[styles.dot, !onDuty && styles.dotOff]} />
        <Text style={styles.dutyText}>{onDuty ? "REQUESTS ON" : "REQUESTS OFF"}</Text>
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
