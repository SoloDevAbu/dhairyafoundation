import Constants from "expo-constants"
import * as Location from "expo-location"
import { router, useFocusEffect } from "expo-router"
import {
  BellRing,
  ChevronRight,
  Languages,
  LogOut,
  type LucideIcon,
  MapPin,
  Moon,
  Phone,
  Sun,
  SunMoon,
  Truck,
} from "lucide-react-native"
import { type ReactNode, useCallback, useState } from "react"
import { Alert, Linking, Text, View } from "react-native"

import { ScreenContainer, TabHeader } from "@/components/common"
import { Avatar, Badge, PressableArea, Select, Switch } from "@/components/ui"
import {
  formatPhone,
  type Language,
  type ThemeMode,
  useProfile,
} from "@/features/profile/profile-context"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const THEMES: {
  mode: ThemeMode
  title: string
  body: string
  Icon: LucideIcon
}[] = [
  {
    mode: "light",
    title: "Light Mode",
    body: "Bright daylight appearance",
    Icon: Sun,
  },
  {
    mode: "dark",
    title: "Dark Mode",
    body: "Low-glare night appearance",
    Icon: Moon,
  },
  {
    mode: "system",
    title: "Automatic Mode",
    body: "Follows device system theme",
    Icon: SunMoon,
  },
]

const LANGUAGES = ["en", "mr", "hi"] as const
const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  mr: "मराठी (Marathi)",
  hi: "हिन्दी (Hindi)",
}

/** Settings tab: profile, appearance, alerts, location, language, helpline, sign out. */
export default function SettingsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { profile, settings, updateSettings, clear } = useProfile()
  const [locationOn, setLocationOn] = useState(false)
  const firstName = profile.fullName.split(" ")[0] ?? ""
  const version = Constants.expoConfig?.version ?? "1.0.0"

  // Re-check the real permission whenever the screen is shown (user may change it in Settings).
  useFocusEffect(
    useCallback(() => {
      Location.getForegroundPermissionsAsync()
        .then((p) => setLocationOn(p.status === "granted"))
        .catch(() => setLocationOn(false))
    }, [])
  )

  const toggleLocation = async (on: boolean) => {
    if (on) {
      const p = await Location.requestForegroundPermissionsAsync()
      if (p.status === "granted") {
        setLocationOn(true)
        return
      }
      if (!p.canAskAgain) {
        Alert.alert(
          "Location is blocked",
          "Turn on location for this app in your phone's Settings.",
          [
            { text: "Not now", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ]
        )
      }
      return
    }
    Alert.alert(
      "Turn off location?",
      "Android only lets you turn it off from the phone's Settings. Without location we can't find the nearest ambulance.",
      [
        { text: "Keep on", style: "cancel" },
        { text: "Open Settings", onPress: () => Linking.openSettings() },
      ]
    )
  }

  const changeLanguage = (lang: Language) => {
    updateSettings({ language: lang })
    if (lang !== "en") {
      Alert.alert(
        "Coming soon",
        `${LANGUAGE_LABELS[lang]} translation is on the way. The app stays in English for now.`
      )
    }
  }

  const signOut = () =>
    Alert.alert("Sign out?", "You'll need your mobile OTP to sign in again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          await clear()
          router.replace("/login")
        },
      },
    ])

  return (
    <ScreenContainer inTabs>
      <TabHeader
        title="Settings"
        right={<Badge label={`${profile.bloodGroup ?? "—"} · ${firstName}`} />}
      />
      <Section title="Profile">
        <PressableArea
          onPress={() => router.push("/edit-profile")}
          style={[styles.card, styles.profile]}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          <Avatar name={profile.fullName} uri={profile.photoUri} size={52} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{profile.fullName}</Text>
            <Text style={styles.mono}>
              {profile.bloodGroup ?? "—"} · +91 {formatPhone(profile.phone)}
            </Text>
          </View>
          <ChevronRight size={18} color={colors.mutedForeground} />
        </PressableArea>
      </Section>

      <Section
        title="Appearance"
        right={THEMES.find((t) => t.mode === settings.themeMode)?.title}
      >
        <View style={styles.card}>
          {THEMES.map(({ mode, title, body, Icon }, i) => (
            <Row
              key={mode}
              first={i === 0}
              Icon={Icon}
              title={title}
              body={body}
              right={
                <Switch
                  value={settings.themeMode === mode}
                  // One mode is always on: switching one on turns the others off.
                  onValueChange={(on) => {
                    if (on) updateSettings({ themeMode: mode })
                  }}
                  accessibilityLabel={title}
                />
              }
            />
          ))}
        </View>
      </Section>

      <Section title="Notifications & Location">
        <View style={styles.card}>
          <Row
            first
            Icon={BellRing}
            title="Blood SMS Alerts"
            body={`Nearby urgent ${profile.bloodGroup ?? ""} requests`.trim()}
            right={
              <Switch
                value={settings.bloodAlerts}
                onValueChange={(v) => updateSettings({ bloodAlerts: v })}
                accessibilityLabel="Blood SMS alerts"
              />
            }
          />
          <Row
            Icon={Truck}
            title="Ride Status Updates"
            body="Live ambulance arrival alerts"
            right={
              <Switch
                value={settings.rideUpdates}
                onValueChange={(v) => updateSettings({ rideUpdates: v })}
                accessibilityLabel="Ride status updates"
              />
            }
          />
          <Row
            Icon={MapPin}
            title="Location Access"
            body={
              locationOn
                ? `${profile.city.split(",")[0]} · GPS enabled`
                : "Off · needed to find the nearest ambulance"
            }
            right={
              <Switch
                value={locationOn}
                onValueChange={toggleLocation}
                accessibilityLabel="Location access"
              />
            }
          />
        </View>
      </Section>

      <Section title="Support & Account">
        <View style={styles.card}>
          <View style={styles.selectRow}>
            <RowIcon Icon={Languages} />
            <Text style={[styles.rowTitle, styles.flex]}>Language</Text>
            <View style={styles.select}>
              <Select
                value={settings.language}
                options={LANGUAGES}
                labels={LANGUAGE_LABELS}
                onChange={changeLanguage}
              />
            </View>
          </View>
          <Row
            Icon={Phone}
            title="24/7 Emergency Helpline"
            body={NGO_HELPLINE}
            mono
            onPress={() => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)}
          />
          <Row Icon={LogOut} title="Sign Out" danger onPress={signOut} />
        </View>
      </Section>

      <Text style={[styles.mono, styles.center]}>
        dhairyafoundation · v{version}
      </Text>
    </ScreenContainer>
  )
}

function Section({
  title,
  right,
  children,
}: {
  title: string
  right?: string
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
        {right && <Text style={styles.sectionRight}>{right}</Text>}
      </View>
      {children}
    </View>
  )
}

function RowIcon({ Icon, danger }: { Icon: LucideIcon; danger?: boolean }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.icon}>
      <Icon size={16} color={danger ? colors.primary : colors.foreground} />
    </View>
  )
}

function Row({
  Icon,
  title,
  body,
  right,
  onPress,
  first,
  danger,
  mono,
}: {
  Icon: LucideIcon
  title: string
  body?: string
  right?: ReactNode
  onPress?: () => void
  first?: boolean
  danger?: boolean
  mono?: boolean
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const content = (
    <>
      <RowIcon Icon={Icon} danger={danger} />
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, danger && styles.danger]}>{title}</Text>
        {body && (
          <Text style={mono ? styles.mono : styles.rowBody}>{body}</Text>
        )}
      </View>
      {right ??
        (onPress && <ChevronRight size={18} color={colors.mutedForeground} />)}
    </>
  )
  const style = [styles.row, !first && styles.divider]
  return onPress ? (
    <PressableArea onPress={onPress} style={style} accessibilityRole="button">
      {content}
    </PressableArea>
  ) : (
    <View style={style}>{content}</View>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  section: { gap: 8 },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.mutedForeground,
  },
  sectionRight: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    color: colors.primary,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  profile: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  selectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  select: { width: 170 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  icon: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  rowBody: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 1,
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 1,
  },
  danger: { color: colors.primary },
}))
