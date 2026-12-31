import { Redirect, router } from "expo-router"
import {
  BadgeCheck,
  Check,
  CircleX,
  Clock,
  Phone,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native"
import { ActivityIndicator, Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { useApplication } from "@/features/rider/application-context"
import { reviewLabel } from "@/features/rider/document-card"
import {
  AMBULANCE_PHOTO,
  formatWhen,
  PORTRAIT,
  REQUIRED_DOCUMENTS,
} from "@/features/rider/documents"
import { showAlert } from "@/lib/app-alert"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { type Colors, fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { signOut } from "@/services/auth"

type StepState = "done" | "current" | "failed" | "todo"

/**
 * Verification Status: where a new driver waits while an admin reviews their documents
 * (web admin panel). Shows under review / action needed / approved / not approved.
 * Also opened from driver Settings → My Documents.
 */
export default function RiderVerificationScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { data, error, reload } = useApplication()
  const { refresh } = useAuth()

  if (!data) {
    return (
      <ScreenContainer header={<ScreenHeader title="Verification Status" />}>
        {error ? (
          <>
            <Text style={styles.body}>{error.message}</Text>
            <Button label="Try Again" onPress={reload} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </ScreenContainer>
    )
  }

  const { application } = data
  if (!application) return <Redirect href="/rider-documents" />

  const approved = application.status === "approved"
  const suspended = application.status === "suspended"
  const rejected = application.status === "rejected"
  const submitted = application.status === "pending"
  const items = [
    ...(data.ambulance
      ? [
          {
            key: "ambulance",
            title: `Ambulance ${data.ambulance.registrationNumber}`,
            Icon: AMBULANCE_PHOTO.Icon,
            value: data.ambulance,
          },
        ]
      : []),
    { key: "portrait", ...PORTRAIT, value: data.portrait },
    { key: "photo", ...AMBULANCE_PHOTO, value: data.ambulancePhoto },
    ...REQUIRED_DOCUMENTS.map((d) => ({
      key: d.type,
      ...d,
      value: data.documents[d.type],
    })),
  ]
  const openedFromSettings = router.canGoBack()

  const hero: {
    Icon: LucideIcon
    tone: keyof Colors
    title: string
    body: string
  } = approved
    ? {
        Icon: BadgeCheck,
        tone: "successText",
        title: "You're approved!",
        body: "Set your working hours in Calendar and turn requests on to start.",
      }
    : suspended
      ? {
          Icon: CircleX,
          tone: "destructive",
          title: "Account suspended",
          body:
            application.reason ??
            "Your driver account is suspended. Call the helpline for details.",
        }
      : rejected
        ? {
            Icon: TriangleAlert,
            tone: "destructive",
            title: "Action needed",
            body:
              application.reason ??
              "Some details were rejected. Fix them and submit again.",
          }
        : {
            Icon: Clock,
            tone: "warning",
            title: "Application under review",
            body: "Our team is checking your details. This usually takes 24–48 hours. The result shows here.",
          }

  const reviewStep: StepState = approved
    ? "done"
    : submitted
      ? "current"
      : "failed"
  const steps: { title: string; detail: string; state: StepState }[] = [
    { title: "Account created", detail: "", state: "done" },
    {
      title: "Application submitted",
      detail: formatWhen(application.submittedAt),
      state: "done",
    },
    {
      title: "Admin review",
      detail: approved
        ? `Approved ${formatWhen(application.reviewedAt)}`
        : submitted
          ? "In progress"
          : suspended
            ? "Suspended"
            : "Changes needed",
      state: reviewStep,
    },
    {
      title: "Ready to drive",
      detail: approved ? "Turn requests on from the Today tab" : "After approval",
      state: approved ? "done" : "todo",
    },
  ]

  const callHelpline = () => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)

  const onBack = () => {
    if (openedFromSettings) return router.back()
    showAlert("Leave this screen?", "You can check your status any time.", [
      { text: "Stay", style: "cancel" },
      { text: "Book an Ambulance", onPress: () => router.replace("/home") },
      {
        text: "Sign Out",
        onPress: async () => {
          await signOut()
          router.replace("/login")
        },
      },
    ])
  }

  const startDriving = async () => {
    // The account may still say "pending" from before the approval.
    await refresh()
    router.replace("/duty")
  }

  const footer = approved ? (
    openedFromSettings ? (
      <Button
        label="Change Details"
        variant="outline"
        onPress={() => router.push("/rider-documents")}
      />
    ) : (
      <Button label="Start Driving" variant="success" onPress={startDriving} />
    )
  ) : rejected ? (
    <Button
      label="Fix and Resubmit"
      onPress={() => router.push("/rider-documents")}
    />
  ) : (
    <Button
      label="Call Helpline"
      variant="secondary"
      icon={<Phone size={18} color={colors.foreground} />}
      onPress={callHelpline}
    />
  )

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={approved && openedFromSettings ? "My Application" : "Verification Status"}
          subtitle={`Submitted ${formatWhen(application.submittedAt)}`}
          onBack={onBack}
        />
      }
      footer={footer}
    >
      <Card style={styles.hero}>
        <View style={styles.heroIcon}>
          <hero.Icon size={28} color={colors[hero.tone]} />
        </View>
        <Text style={styles.heroTitle} accessibilityRole="header">
          {hero.title}
        </Text>
        <Text style={styles.body}>{hero.body}</Text>
      </Card>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Progress</Text>
        <Card style={styles.steps}>
          {steps.map((s, i) => (
            <Step
              key={s.title}
              {...s}
              last={i === steps.length - 1}
            />
          ))}
        </Card>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>What we check</Text>
        <Card style={styles.docs}>
          {items.map((d, i) => {
            const status = reviewLabel(d.value.status, true)
            return (
              <View
                key={d.key}
                style={[styles.docRow, i > 0 && styles.divider]}
              >
                <d.Icon size={20} color={colors.mutedForeground} />
                <View style={styles.docText}>
                  <Text style={styles.docTitle}>{d.title}</Text>
                  {d.value.status === "rejected" && d.value.reason && (
                    <Text style={styles.docReason}>{d.value.reason}</Text>
                  )}
                </View>
                <Badge label={status.label} tone={status.tone} />
              </View>
            )
          })}
        </Card>
      </View>

      <Card style={styles.help}>
        <Text style={styles.body}>
          Questions about your verification? Call our 24/7 helpline.
        </Text>
        <Text style={styles.mono} onPress={callHelpline} accessibilityRole="link">
          {NGO_HELPLINE}
        </Text>
      </Card>
    </ScreenContainer>
  )
}

function Step({
  title,
  detail,
  state,
  last,
}: {
  title: string
  detail: string
  state: StepState
  last: boolean
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View
          style={[
            styles.dot,
            state === "done" && styles.dotDone,
            state === "current" && styles.dotCurrent,
            state === "failed" && styles.dotFailed,
          ]}
        >
          {state === "done" && (
            <Check size={14} color={colors.primaryForeground} />
          )}
          {state === "failed" && (
            <TriangleAlert size={12} color={colors.primaryForeground} />
          )}
        </View>
        {!last && (
          <View style={[styles.line, state === "done" && styles.lineDone]} />
        )}
      </View>
      <View style={[styles.stepText, !last && styles.stepGap]}>
        <Text
          style={[styles.stepTitle, state === "todo" && styles.stepTodo]}
        >
          {title}
        </Text>
        {!!detail && <Text style={styles.meta}>{detail}</Text>}
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  hero: { alignItems: "center", gap: 8, paddingVertical: 24 },
  heroIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    fontFamily: fonts.title,
    fontSize: 22,
    color: colors.foreground,
    textAlign: "center",
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
    textAlign: "center",
  },
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  steps: { gap: 0 },
  step: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center", width: 24 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: {
    backgroundColor: colors.successSolid,
    borderColor: colors.successSolid,
  },
  dotCurrent: { borderColor: colors.warning, borderWidth: 6 },
  dotFailed: {
    backgroundColor: colors.destructive,
    borderColor: colors.destructive,
  },
  line: { flex: 1, width: 2, minHeight: 16, backgroundColor: colors.border },
  lineDone: { backgroundColor: colors.successSolid },
  stepText: { flex: 1, gap: 2, paddingTop: 2 },
  stepGap: { paddingBottom: 16 },
  stepTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 15,
    color: colors.foreground,
  },
  stepTodo: { color: colors.mutedForeground },
  meta: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  docs: { gap: 0, paddingVertical: 4 },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  docText: { flex: 1, gap: 2 },
  docTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: colors.foreground,
  },
  docReason: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.destructive,
  },
  help: { alignItems: "center", gap: 6 },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 16,
    color: colors.primary,
    padding: 8,
  },
}))
