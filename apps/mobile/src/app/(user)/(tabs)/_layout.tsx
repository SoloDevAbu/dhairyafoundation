import { Tabs } from "expo-router"
import {
  Ambulance,
  Droplet,
  HandHeart,
  Route,
  Settings,
} from "lucide-react-native"
import { type ColorValue, View } from "react-native"

import { useBooking } from "@/features/booking/booking-context"
import { MOCK_DONOR_ALERTS } from "@/features/blood/mock-donor-alerts"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Red dot on the My Trips tab while a request is open or a trip is live. */
function TripIcon({ color, size }: { color: ColorValue; size: number }) {
  const styles = useStyles()
  const { activeRequest, liveBooking } = useBooking()
  const active = !!activeRequest || !!liveBooking
  return (
    <View>
      <Route size={size} color={color as string} />
      {active && <View style={styles.dot} />}
    </View>
  )
}

export default function UserTabsLayout() {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: styles.label,
        tabBarStyle: styles.bar,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Ambulance",
          tabBarIcon: ({ color, size }) => (
            <Ambulance size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="blood"
        options={{
          title: "Blood",
          tabBarIcon: ({ color, size }) => (
            <Droplet size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="donate"
        options={{
          title: "Donate",
          tabBarIcon: ({ color, size }) => (
            <HandHeart size={size} color={color} />
          ),
          tabBarBadge: MOCK_DONOR_ALERTS.length || undefined,
          tabBarBadgeStyle: styles.badge,
        }}
      />
      <Tabs.Screen
        name="trip"
        options={{
          title: "My Trips",
          tabBarIcon: ({ color, size }) => (
            <TripIcon size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size }) => (
            <Settings size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  )
}

const useStyles = makeStyles((colors) => ({
  bar: {
    backgroundColor: colors.card,
    borderTopColor: colors.border,
  },
  label: { fontFamily: fonts.bodySemi, fontSize: 12 },
  badge: {
    backgroundColor: colors.primary,
    color: colors.primaryForeground,
    fontFamily: fonts.bodySemi,
    fontSize: 11,
  },
  dot: {
    position: "absolute",
    top: -2,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: colors.card,
  },
}))
