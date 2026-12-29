import { router } from "expo-router"
import { useEffect, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import { SafeAreaView } from "react-native-safe-area-context"

import { useAuth } from "@/features/auth/auth-context"
import { homeRouteFor } from "@/features/auth/home-route"
import { loadRole } from "@/features/auth/saved-role"
import { EcgLine } from "@/features/splash/ecg-line"
import { HealthSatellites } from "@/features/splash/health-satellites"
import { SplashBackdrop } from "@/features/splash/splash-backdrop"
import { SplashLogo } from "@/features/splash/splash-logo"
import { T } from "@/features/splash/timeline"
import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"

/**
 * Cinematic intro (≤ 2.6 s): glow + particles, ECG trace, the logo pieces fly
 * in and lock with a shockwave and heartbeat, then the name and tagline.
 * Tap anywhere to skip. Reduced motion shows the finished logo straight away.
 */
export default function SplashScreen() {
  const styles = useStyles()
  const { width, height } = useWindowDimensions()
  const reduced = useReducedMotion()
  const { status, context } = useAuth()
  const [animationDone, setAnimationDone] = useState(false)

  const logoSize = Math.round(Math.min(Math.max(width * 0.3, 96), 140))

  // A saved session goes straight in, on the side it signed in to; else Login.
  useEffect(() => {
    if (!animationDone || status === "loading") return
    if (status === "signed-out") {
      router.replace("/login")
      return
    }
    let active = true
    void loadRole().then((role) => {
      if (active) router.replace(homeRouteFor(context, role))
    })
    return () => {
      active = false
    }
  }, [animationDone, status, context])

  useEffect(() => {
    const t = setTimeout(
      () => setAnimationDone(true),
      reduced ? T.reducedDone : T.done
    )
    return () => clearTimeout(t)
  }, [reduced])

  const name = useSharedValue(reduced ? 1 : 0)
  const tagline = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    if (reduced) return
    const cfg = { duration: T.textIn, easing: Easing.out(Easing.cubic) }
    name.value = withDelay(T.name, withTiming(1, cfg))
    tagline.value = withDelay(T.tagline, withTiming(1, cfg))
  }, [reduced, name, tagline])

  const nameStyle = useAnimatedStyle(() => ({
    opacity: name.value,
    transform: [{ translateY: 14 * (1 - name.value) }],
  }))
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: tagline.value,
    transform: [{ translateY: 10 * (1 - tagline.value) }],
  }))

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <Pressable
        style={styles.fill}
        onPress={() => setAnimationDone(true)}
        accessibilityRole="button"
        accessibilityLabel="Skip intro"
      >
        <SplashBackdrop width={width} height={height} reduced={reduced} />
        {!reduced && <EcgLine width={width} />}
        {!reduced && <HealthSatellites width={width} height={height} />}

        <View style={styles.center}>
          <SplashLogo
            size={logoSize}
            width={width}
            height={height}
            reduced={reduced}
          />
          <View style={styles.text}>
            <Animated.Text
              style={[styles.title, nameStyle]}
              accessibilityRole="header"
            >
              Dhairya Helpline
            </Animated.Text>
            <Animated.View style={taglineStyle}>
              <Text style={styles.subtitle}>
                Connecting Lives. Saving Lives.
              </Text>
            </Animated.View>
          </View>
        </View>
      </Pressable>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 28,
    paddingHorizontal: 24,
  },
  text: { alignItems: "center", gap: 8 },
  title: {
    fontFamily: fonts.title,
    fontSize: 28,
    letterSpacing: 0.3,
    color: colors.foreground,
  },
  subtitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    letterSpacing: 0.4,
    color: colors.mutedForeground,
    textAlign: "center",
  },
}))
