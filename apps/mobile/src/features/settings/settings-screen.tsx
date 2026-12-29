import Constants from "expo-constants"
import * as Location from "expo-location"
import { router, useFocusEffect } from "expo-router"
import {
  BellRing,
  ChevronRight,
  LogOut,
  MessageSquareWarning,
  type LucideIcon,
  MapPin,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  SunMoon,
  Truck,
  Info,
} from "lucide-react-native"
import { type ReactNode, useCallback, useState } from "react"
import { Linking, Text, View } from "react-native"

import { ScreenContainer, TabHeader } from "@/components/common"
import { Avatar, Badge, PressableArea, Switch } from "@/components/ui"
import {
  formatPhone,
  type ThemeMode,
  useProfile,
} from "@/features/profile/profile-context"
import { CATEGORY_LABELS } from "@/features/booking/catalog"
import { useRider } from "@/features/rider/rider-context"
import { RiderScreen } from "@/features/rider/rider-header"
import { showAlert } from "@/lib/app-alert"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { signOut as authSignOut, signOutAllDevices } from "@/services/auth"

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

type DriverInfo = {
  name: string
  /** 10 digits, or null when the account has no phone number. */
  phone: string | null
  vehicleNumber: string | null
  category: string | null
}

/** Settings tab of the driver area, with the driver's own card data. */
export function DriverSettingsScreen() {
  const { name, phone, card } = useRider()
  return (
    <SettingsScreen
      driver={{
        name,
        phone: phone?.replace("+91", "") ?? null,
        vehicleNumber: card?.vehicleNumber ?? null,
        category: card?.category ? CATEGORY_LABELS[card.category] : null,
      }}
    />
  )
}

/**
 * Settings tab for both roles: profile, appearance, alerts, location, helpline, sign out.
 * English only: no language picker.
 * Without `driver`: blood donor profile (Edit Profile) + Blood SMS / ride updates.
 * With `driver`: driver + vehicle (changed via the NGO) + new ride alerts, inside the dark driver header.
 */
export function SettingsScreen({ driver }: { driver?: DriverInfo }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { profile, settings, updateSettings, setBloodAlerts, clear } =
    useProfile()
  const [savingAlerts, setSavingAlerts] = useState(false)
  const [locationOn, setLocationOn] = useState(false)
  const rider = driver !== undefined
  const name = driver ? driver.name : profile.fullName
  const vehicle = [driver?.vehicleNumber, driver?.category]
    .filter(Boolean)
    .join(" · ")
  const firstName = name.split(" ")[0] ?? ""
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
        showAlert(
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
    showAlert(
      "Turn off location?",
      "Android only lets you turn it off from the phone's Settings. Without location we can't find the nearest ambulance.",
      [
        { text: "Keep on", style: "cancel" },
        { text: "Open Settings", onPress: () => Linking.openSettings() },
      ]
    )
  }

  const toggleBloodAlerts = async (on: boolean) => {
    setSavingAlerts(true)
    const result = await setBloodAlerts(on)
    setSavingAlerts(false)
    if (!result.ok) showAlert("Not saved", result.message)
  }

  const leave = async () => {
    await clear()
    router.replace("/login")
  }

  const signOut = () =>
    showAlert(
      "Sign out?",
      "You'll need your email and password to sign in again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign Out",
          style: "destructive",
          onPress: async () => {
            await authSignOut()
            await leave()
          },
        },
        {
          text: "Sign Out All Devices",
          onPress: async () => {
            const everywhere = await signOutAllDevices()
            await leave()
            if (!everywhere) {
              showAlert(
                "Other devices are still signed in",
                "This phone is signed out, but we couldn't reach the server for the others. Sign in and try again."
              )
            }
          },
        },
      ]
    )

  const editProfile = () => {
    if (!rider) {
      router.push("/edit-profile")
      return
    }
    showAlert(
      "Driver profile",
      "Your name, vehicle and documents are verified by Dhairya Foundation. Call the helpline to change them.",
      [
        { text: "Close", style: "cancel" },
        {
          text: "Call Helpline",
          onPress: () => Linking.openURL(`tel:${NGO_HELPLINE_E164}`),
        },
      ]
    )
  }

  const Container = rider ? RiderScreen : ScreenContainerInTabs

  return (
    <Container>
      <TabHeader
        title="Settings"
        right={
          <Badge
            label={`${driver ? (driver.category ?? "Driver") : (profile.bloodGroup ?? "Account")}${firstName ? ` · ${firstName}` : ""}`}
          />
        }
      />
      <Section title="Profile">
        <PressableArea
          onPress={editProfile}
          style={[styles.card, styles.profile]}
          accessibilityRole="button"
          accessibilityLabel={rider ? "Driver profile" : "Edit profile"}
        >
          <Avatar
            name={name}
            uri={rider ? undefined : profile.photoUri}
            size={52}
          />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{name}</Text>
            <Text style={styles.mono}>
              {rider
                ? vehicle
                : [
                    profile.bloodGroup,
                    profile.phone && `+91 ${formatPhone(profile.phone)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || profile.email}
            </Text>
            {driver?.phone ? (
              <Text style={styles.mono}>+91 {formatPhone(driver.phone)}</Text>
            ) : null}
          </View>
          <ChevronRight size={18} color={colors.mutedForeground} />
        </PressableArea>
      </Section>

      {rider && (
        <Section title="Verification">
          <View style={styles.card}>
            <Row
              first
              Icon={ShieldCheck}
              title="My Application"
              body="Documents, ambulance and photos"
              onPress={() => router.push("/rider-verification")}
            />
          </View>
        </Section>
      )}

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
          {!rider && (
            <Row
              first
              Icon={BellRing}
              title="Blood SMS Alerts"
              body={`Nearby urgent ${profile.bloodGroup ?? ""} requests`.trim()}
              right={
                <Switch
                  value={profile.bloodAlerts}
                  disabled={savingAlerts}
                  onValueChange={toggleBloodAlerts}
                  accessibilityLabel="Blood SMS alerts"
                />
              }
            />
          )}
          <Row
            first={rider}
            Icon={rider ? BellRing : Truck}
            title={rider ? "New Ride Alerts" : "Ride Status Updates"}
            body={
              rider
                ? "Sound + notification for emergency rides on duty"
                : "Live ambulance arrival alerts"
            }
            right={
              <Switch
                value={settings.rideUpdates}
                onValueChange={(v) => updateSettings({ rideUpdates: v })}
                accessibilityLabel={
                  rider ? "New ride alerts" : "Ride status updates"
                }
              />
            }
          />
          <Row
            Icon={MapPin}
            title="Location Access"
            body={
              locationOn
                ? [profile.city.split(",")[0], "GPS enabled"]
                    .filter(Boolean)
                    .join(" · ")
                : rider
                  ? "Off · needed to get rides near you"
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
          <Row
            first
            Icon={Phone}
            title="24/7 Emergency Helpline"
            body={NGO_HELPLINE}
            mono
            onPress={() => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)}
          />
          <Row
            Icon={MessageSquareWarning}
            title="Complaints"
            body="Report a problem and see our answer"
            onPress={() => router.push("/complaint")}
          />
          <Row
            Icon={Info}
            title="About"
            body="Dhairya Social Welfare Foundation"
            onPress={() => router.push("/about")}
          />
          <Row Icon={LogOut} title="Sign Out" danger onPress={signOut} />
        </View>
      </Section>

      <Text style={[styles.mono, styles.center]}>
        Dhairya Helpline · v{version}
      </Text>
    </Container>
  )
}

function ScreenContainerInTabs({ children }: { children: ReactNode }) {
  return <ScreenContainer inTabs>{children}</ScreenContainer>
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
