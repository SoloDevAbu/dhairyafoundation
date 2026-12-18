import {
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from "@expo-google-fonts/instrument-sans"
import { RedHatMono_500Medium } from "@expo-google-fonts/red-hat-mono"
import {
  RedHatText_400Regular,
  RedHatText_500Medium,
  RedHatText_600SemiBold,
} from "@expo-google-fonts/red-hat-text"
import { useFonts } from "expo-font"
import { Stack } from "expo-router/stack"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"

import { AuthProvider } from "@/features/auth/auth-context"
import { ProfileProvider } from "@/features/profile/profile-context"
import { RiderVerificationProvider } from "@/features/rider/verification-context"
import { ThemeProvider, useTheme } from "@/lib/theme-provider"

SplashScreen.preventAutoHideAsync()

export default function RootLayout() {
  const [loaded, error] = useFonts({
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
    RedHatText_400Regular,
    RedHatText_500Medium,
    RedHatText_600SemiBold,
    RedHatMono_500Medium,
  })

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync()
  }, [loaded, error])

  if (!loaded && !error) return null

  return (
    <AuthProvider>
      <ProfileProvider>
        <ThemeProvider>
          <RiderVerificationProvider>
            <AppStack />
          </RiderVerificationProvider>
        </ThemeProvider>
      </ProfileProvider>
    </AuthProvider>
  )
}

/** Root stack + status bar, coloured by the active theme. */
function AppStack() {
  const { scheme, colors } = useTheme()
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  )
}
