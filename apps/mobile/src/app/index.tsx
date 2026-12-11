import { router } from "expo-router"
import { useCallback } from "react"
import { Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { AnimatedProgressBar, FadeInView } from "@/components/animated"
import { AnimatedLogo } from "@/features/splash/animated-logo"
import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/** Total splash time before we move on to the Welcome screen automatically. */
const LOAD_MS = 2200
const LOAD_DELAY = 600

export default function SplashScreen() {
  const styles = useStyles()
  const onLoaded = useCallback(() => {
    router.replace("/welcome")
  }, [])

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.center}>
        <AnimatedLogo />
        <FadeInView delay={350} style={styles.text}>
          <Text style={styles.title} accessibilityRole="header">
            dhairyafoundation
          </Text>
          <Text style={styles.subtitle}>
            Instant Ambulance Dispatch & Nearby Blood Donor Alerts
          </Text>
        </FadeInView>
        <FadeInView delay={500} direction="none">
          <AnimatedProgressBar
            duration={LOAD_MS}
            delay={LOAD_DELAY}
            onComplete={onLoaded}
          />
        </FadeInView>
      </View>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  text: { alignItems: "center", gap: 6, maxWidth: 300 },
  title: { fontFamily: fonts.title, fontSize: 26, color: colors.foreground },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
    textAlign: "center",
  },
}))
