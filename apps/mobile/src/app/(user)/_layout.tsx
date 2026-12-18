import { Stack } from "expo-router/stack"

import { BookingProvider, useBooking } from "@/features/booking/booking-context"
import { AuthGate } from "@/features/auth/auth-gate"
import { LocationPrompt } from "@/features/location/location-prompt"
import { useTheme } from "@/lib/theme-provider"

/** Location pop-up: when allowed, find the pickup again; or use the typed city. */
function UserLocationPrompt() {
  const { locate, setManualCity } = useBooking()
  return (
    <LocationPrompt role="user" onGranted={locate} onManual={setManualCity} />
  )
}

/** Signed-in user area: bottom tabs, plus screens opened on top of them. */
export default function UserLayout() {
  const { colors } = useTheme()
  return (
    <AuthGate>
      <BookingProvider>
        <UserLocationPrompt />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "slide_from_right",
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      </BookingProvider>
    </AuthGate>
  )
}
