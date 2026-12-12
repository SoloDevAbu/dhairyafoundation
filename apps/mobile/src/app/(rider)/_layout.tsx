import { Stack } from "expo-router/stack"

import { RiderProvider } from "@/features/rider/rider-context"
import { useTheme } from "@/lib/theme-provider"

/** Driver area: bottom tabs, plus screens opened on top of them (Ride Receipt). */
export default function RiderLayout() {
  const { colors } = useTheme()
  return (
    <RiderProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </RiderProvider>
  )
}
