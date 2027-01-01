import { NGO_REGISTRATION } from "@workspace/shared/constants"
import Constants from "expo-constants"
import {
  Ambulance,
  CalendarDays,
  ChevronRight,
  Droplet,
  ExternalLink,
  FileText,
  Globe,
  HeartHandshake,
  type LucideIcon,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Tent,
} from "lucide-react-native"
import type { ReactNode } from "react"
import { Linking, Text, View } from "react-native"
import Svg, { Path, Rect } from "react-native-svg"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { PressableArea } from "@/components/ui"
import {
  CROSS_H,
  CROSS_V,
  DROP_PATH,
  LOGO_VIEWBOX,
  TILE,
} from "@/features/splash/timeline"
import { showAlert } from "@/lib/app-alert"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import {
  FOUNDATION,
  FOUNDATION_SOCIAL,
  FOUNDATION_WORK,
} from "@/lib/foundation"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const WORK_ICONS: Record<(typeof FOUNDATION_WORK)[number]["key"], LucideIcon> =
  {
    ambulance: Ambulance,
    blood: Droplet,
    aid: HeartHandshake,
    camps: Tent,
  }

const open = (url: string) =>
  Linking.openURL(url).catch(() =>
    showAlert("Unable to open", "Please try again later.")
  )

/** About the foundation: who we are, what we do, contact, social, legal. */
export default function AboutScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const version = Constants.expoConfig?.version ?? "1.0.0"

  return (
    <ScreenContainer header={<ScreenHeader title="About" />}>
      <View style={styles.hero}>
        <Svg
          width={72}
          height={72}
          viewBox={LOGO_VIEWBOX}
          accessibilityLabel="Dhairya Helpline logo"
        >
          <Rect
            width={TILE.size}
            height={TILE.size}
            rx={TILE.r}
            fill={colors.primary}
          />
          <Path d={DROP_PATH} fill={colors.primaryForeground} />
          <Rect
            x={CROSS_V.x}
            y={CROSS_V.y}
            width={CROSS_V.w}
            height={CROSS_V.h}
            rx={CROSS_V.r}
            fill={colors.primary}
          />
          <Rect
            x={CROSS_H.x}
            y={CROSS_H.y}
            width={CROSS_H.w}
            height={CROSS_H.h}
            rx={CROSS_H.r}
            fill={colors.primary}
          />
        </Svg>
        <Text style={styles.title} accessibilityRole="header">
          {FOUNDATION.appName}
        </Text>
        <Text style={styles.legal}>by {FOUNDATION.legalName}</Text>
        <Text style={styles.mission}>{FOUNDATION.mission}</Text>
      </View>

      <Section title="What we do">
        {FOUNDATION_WORK.map((w, i) => (
          <Row
            key={w.key}
            first={i === 0}
            Icon={WORK_ICONS[w.key]}
            title={w.title}
            body={w.body}
          />
        ))}
      </Section>

      <Section title="Contact">
        <Row
          first
          Icon={Phone}
          title="24/7 Helpline"
          body={NGO_HELPLINE}
          mono
          onPress={() => open(`tel:${NGO_HELPLINE_E164}`)}
        />
        <Row
          Icon={Mail}
          title="Email"
          body={FOUNDATION.email}
          onPress={() => open(`mailto:${FOUNDATION.email}`)}
        />
        <Row
          Icon={MapPin}
          title="Office"
          body={FOUNDATION.address}
          onPress={() => open(FOUNDATION.addressMapUrl)}
        />
        <Row
          Icon={Globe}
          title="Website"
          body={FOUNDATION.websiteLabel}
          onPress={() => open(FOUNDATION.website)}
        />
      </Section>
      <Text style={styles.note}>{FOUNDATION.hours}</Text>

      <Section title="Registration">
        <Row
          first
          Icon={FileText}
          title="Registration No. / नोंदणी क्रमांक"
          body={`${NGO_REGISTRATION.number}\n${NGO_REGISTRATION.numberMarathi}`}
        />
        <Row
          Icon={CalendarDays}
          title="Registration Date / नोंदणी दिनांक"
          body={`${NGO_REGISTRATION.dateLabel}\n${NGO_REGISTRATION.dateLabelMarathi}`}
        />
      </Section>

      <Section title="Follow us">
        {FOUNDATION_SOCIAL.map((s, i) => (
          <Row
            key={s.label}
            first={i === 0}
            Icon={ExternalLink}
            title={s.label}
            onPress={() => open(s.href)}
          />
        ))}
      </Section>

      <Section title="Legal">
        <Row
          first
          Icon={ShieldCheck}
          title="Privacy Policy"
          onPress={() => open(FOUNDATION.privacyUrl)}
        />
        <Row
          Icon={FileText}
          title="Terms of Use"
          onPress={() => open(FOUNDATION.termsUrl)}
        />
      </Section>

      <Text style={[styles.note, styles.center]}>
        {FOUNDATION.appName} · v{version}
      </Text>
    </ScreenContainer>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  )
}

function Row({
  Icon,
  title,
  body,
  onPress,
  first,
  mono,
}: {
  Icon: LucideIcon
  title: string
  body?: string
  onPress?: () => void
  first?: boolean
  mono?: boolean
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const content = (
    <>
      <View style={styles.icon}>
        <Icon size={16} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{title}</Text>
        {body && (
          <Text style={mono ? styles.mono : styles.rowBody}>{body}</Text>
        )}
      </View>
      {onPress && <ChevronRight size={18} color={colors.mutedForeground} />}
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
  hero: { alignItems: "center", gap: 6, paddingVertical: 8 },
  title: {
    fontFamily: fonts.title,
    fontSize: 24,
    color: colors.foreground,
    marginTop: 6,
  },
  legal: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  mission: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.foreground,
    textAlign: "center",
    marginTop: 4,
  },
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.mutedForeground,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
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
    borderRadius: radius.sm,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 15,
    color: colors.foreground,
  },
  rowBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  mono: { fontFamily: fonts.mono, fontSize: 13, color: colors.mutedForeground },
  note: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.mutedForeground,
    paddingHorizontal: 4,
  },
}))
