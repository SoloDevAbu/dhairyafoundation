import { router, useFocusEffect } from "expo-router"
import {
  Ambulance,
  ArrowRight,
  Droplet,
  MapPinned,
  type LucideIcon,
} from "lucide-react-native"
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { AppHeader } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Slide = { Icon: LucideIcon; title: string; body: string }

const slides: Slide[] = [
  {
    Icon: Ambulance,
    title: "Ambulance in minutes",
    body: "Book ICU, Oxygen or Basic ambulances near you, 24/7. Average arrival 6–8 minutes.",
  },
  {
    Icon: MapPinned,
    title: "Track it live",
    body: "See your ambulance on the map, its ETA and the driver's details. Call them in one tap.",
  },
  {
    Icon: Droplet,
    title: "Blood when it matters",
    body: "Get alerts for nearby blood requests and help save a life as a donor.",
  },
]

/** Seconds each slide stays before moving to the next one. */
const AUTO_ADVANCE_MS = 3500

/**
 * Onboarding shown after the splash. Slides auto-advance (and loop) every
 * AUTO_ADVANCE_MS; the timer pauses while the user swipes or the screen is hidden.
 * No other animation (see docs/mobile-ui.md).
 */
export default function WelcomeScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { width } = useWindowDimensions()
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const [index, setIndex] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [focused, setFocused] = useState(true)
  const margin = width >= 600 ? 24 : 16

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )

  const goTo = useCallback(
    (i: number) => {
      scroller.current?.scrollTo({ x: i * width, animated: true })
      setIndex(i)
    },
    [width]
  )

  // Restarts on every slide change, so a manual swipe or dot tap resets the timer.
  useEffect(() => {
    if (dragging || !focused) return
    const t = setTimeout(
      () => goTo((index + 1) % slides.length),
      AUTO_ADVANCE_MS
    )
    return () => clearTimeout(t)
  }, [index, dragging, focused, goTo])

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setDragging(false)
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={{ paddingHorizontal: margin }}>
        <AppHeader />
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => setDragging(true)}
        onScrollEndDrag={() => setDragging(false)}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
      >
        {slides.map(({ Icon, title, body }) => (
          <View
            key={title}
            style={[styles.slide, { width, paddingHorizontal: margin + 8 }]}
          >
            <View style={styles.iconOuter}>
              <View style={styles.iconInner}>
                <Icon size={56} color={colors.primary} strokeWidth={1.75} />
              </View>
            </View>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.bottom, { paddingHorizontal: margin }]}>
        <View style={styles.dots} accessibilityRole="tablist">
          {slides.map((s, i) => (
            <PressableArea
              key={s.title}
              onPress={() => goTo(i)}
              hitSlop={10}
              accessibilityRole="tab"
              accessibilityLabel={`Slide ${i + 1} of ${slides.length}`}
              accessibilityState={{ selected: i === index }}
              style={[styles.dot, i === index && styles.dotActive]}
            >
              <View />
            </PressableArea>
          ))}
        </View>

        <Button
          label="Get Started"
          onPress={() => router.push("/login")}
          icon={<ArrowRight size={18} color={colors.primaryForeground} />}
          style={styles.button}
        />
      </View>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background, paddingTop: 16 },
  pager: { flex: 1 },
  slide: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  iconOuter: {
    width: 168,
    height: 168,
    borderRadius: 84,
    backgroundColor: colors.blush,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  iconInner: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: fonts.title,
    fontSize: 26,
    lineHeight: 32,
    color: colors.foreground,
    textAlign: "center",
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: colors.mutedForeground,
    textAlign: "center",
    maxWidth: 340,
  },
  bottom: { gap: 24, paddingBottom: 24, alignItems: "center" },
  dots: { flexDirection: "row", gap: 8 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
  dotActive: { width: 24, backgroundColor: colors.primary },
  button: { alignSelf: "stretch", maxWidth: 480, width: "100%" },
}))
