import { router, usePathname } from "expo-router"
import { Stack } from "expo-router/stack"
import { useEffect, useRef } from "react"

import { TripProvider, useTrip } from "@/features/ambulance/trip-context"
import { LocationPrompt } from "@/features/location/location-prompt"
import { useTheme } from "@/lib/theme-provider"

/**
 * Opens the right trip screen once per booking step:
 * driver accepts → "Ambulance Assigned" (OTP); driver enters the OTP → "Live Trip Tracking".
 */
function OpenTripScreens() {
  const { state } = useTrip()
  const pathname = usePathname()
  const shown = useRef<string | null>(null)
  const step =
    state.status === "accepted" || state.status === "in_progress"
      ? `${state.bookingId}:${state.status}`
      : null

  useEffect(() => {
    if (!step || shown.current === step) return
    shown.current = step
    if (step.endsWith(":accepted")) {
      router.push("/ambulance-assigned")
    } else if (pathname === "/ambulance-assigned") {
      router.replace("/trip-tracking")
    } else {
      router.push("/trip-tracking")
    }
    // Only react to a new step, not to navigation.
  }, [step])

  return null
}

/** Location pop-up: when allowed, find the pickup again; or use the typed city. */
function UserLocationPrompt() {
  const { locate, setManualCity } = useTrip()
  return (
    <LocationPrompt role="user" onGranted={locate} onManual={setManualCity} />
  )
}

/** Signed-in user area: bottom tabs, plus screens opened on top of them. */
export default function UserLayout() {
  const { colors } = useTheme()
  return (
    <TripProvider>
      <OpenTripScreens />
      <UserLocationPrompt />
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
