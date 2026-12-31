import { router } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { type ReactNode, useState } from "react"
import {
  RefreshControl,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { PressableArea } from "@/components/ui"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { useRider } from "@/features/rider/rider-context"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Dark driver bar on every driver tab: initials (tap → Settings),
 * name, vehicle · category, and the Requests on / off switch (V2 opt-in to
 * city invitations; confirmed journeys stay either way).
 */
export function RiderHeader() {
  const styles = useStyles()
  const {
    name,
    card,
    requestsEnabled: onDuty,
    setRequestsEnabled: setOnDuty,
    switching,
    eligibility,
  } = useRider()
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("")

  const toggleDuty = () => {
    if (!onDuty) {
      setOnDuty(true)
      return
    }
    showAlert(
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
          {name}
        </Text>
        <Text style={styles.sub}>
          {[
            card?.vehicleNumber,
            card?.category ? CATEGORY_LABELS[card.category] : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      <PressableArea
        onPress={toggleDuty}
        disabled={switching || !eligibility}
        style={[styles.duty, !onDuty && styles.dutyOff]}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityState={{ checked: onDuty, busy: switching }}
        accessibilityLabel="Receive new requests"
      >
        <View style={[styles.dot, !onDuty && styles.dotOff]} />
        <Text style={styles.dutyText}>{switching ? "PLEASE WAIT" : onDuty ? "REQUESTS ON" : "REQUESTS OFF"}</Text>
      </PressableArea>
    </View>
  )
}

/** Driver tab screen: dark header (status bar included) + scrolling content. */
export function RiderScreen({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const { error, refresh } = useRider()
  const [refreshing, setRefreshing] = useState(false)
  const pull = async () => {
    setRefreshing(true)
    await refresh()
    setRefreshing(false)
  }
  const margin = width >= 600 ? 24 : 16
  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <RiderHeader />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingHorizontal: margin }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={pull}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {error ? (
          <PressableArea
            onPress={pull}
            style={styles.error}
            accessibilityRole="button"
          >
            <Text style={styles.errorText}>{error.message} Tap to retry.</Text>
          </PressableArea>
        ) : null}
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
  error: {
    minHeight: 48,
    justifyContent: "center",
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
  },
  errorText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.destructive,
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
