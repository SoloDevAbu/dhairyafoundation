import { Stack } from "expo-router/stack"

import { TripProvider } from "@/features/ambulance/trip-context"
import { useTheme } from "@/lib/theme-provider"

/** Signed-in user area: bottom tabs, plus Edit Profile opened on top of them. */
export default function UserLayout() {
  const { colors } = useTheme()
  return (
    <TripProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </TripProvider>
  )
}
