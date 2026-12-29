import { Stack } from "expo-router/stack"

import { AuthGate } from "@/features/auth/auth-gate"
import { ApplicationProvider } from "@/features/rider/application-context"
import { useTheme } from "@/lib/theme-provider"

/**
 * New driver onboarding: Upload Documents → Verification Status.
 * Outside `(rider)` so an unapproved driver never sees Duty or the location pop-up.
 */
export default function OnboardingLayout() {
  const { colors } = useTheme()
  return (
    <AuthGate>
      <ApplicationProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      </ApplicationProvider>
    </AuthGate>
  )
}
