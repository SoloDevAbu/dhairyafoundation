import { Tabs } from "expo-router"
import { BellRing, LayoutGrid, Settings, Wallet } from "lucide-react-native"

import { useRider } from "@/features/rider/rider-context"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/** Driver bottom tabs: Duty · Requests · Earnings · Settings (no role switch). */
export default function RiderTabs() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { requests } = useRider()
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
        name="duty"
        options={{
          title: "Duty",
          tabBarIcon: ({ color, size }) => (
            <LayoutGrid size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="requests"
        options={{
          title: "Requests",
          tabBarIcon: ({ color, size }) => (
            <BellRing size={size} color={color} />
          ),
          tabBarBadge: requests.length || undefined,
          tabBarBadgeStyle: styles.badge,
        }}
      />
      <Tabs.Screen
        name="earnings"
        options={{
          title: "Earnings",
          tabBarIcon: ({ color, size }) => <Wallet size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="driver-settings"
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
  bar: { backgroundColor: colors.card, borderTopColor: colors.border },
  label: { fontFamily: fonts.bodySemi, fontSize: 12 },
  badge: {
    backgroundColor: colors.primary,
    color: colors.primaryForeground,
    fontFamily: fonts.bodySemi,
    fontSize: 11,
  },
}))
