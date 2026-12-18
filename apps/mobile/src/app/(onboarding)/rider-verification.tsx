import { Redirect, router } from "expo-router"
import {
  BadgeCheck,
  Check,
  CircleX,
  Clock,
  FlaskConical,
  Phone,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native"
import { Alert, Linking, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { docStatusLabel } from "@/features/rider/document-card"
import { formatWhen, REQUIRED_DOCUMENTS } from "@/features/rider/documents"
import { useRiderVerification } from "@/features/rider/verification-context"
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
  const { state, actionNeeded, startApplication, mock } =
    useRiderVerification()

  if (state.approval === "not_submitted")
    return <Redirect href="/rider-documents" />

  const approved = state.approval === "approved"
  const rejected = state.approval === "rejected"
  const fixCount = REQUIRED_DOCUMENTS.filter((d) => {
    const s = state.docs[d.type].status
    return s === "rejected" || s === "ready"
  }).length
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
        body: "All documents are verified. You can go on duty and receive emergency rides.",
      }
    : rejected
      ? {
          Icon: CircleX,
          tone: "destructive",
          title: "Application not approved",
          body:
            state.rejectReason ??
            "Your application could not be approved. Call the helpline for details.",
        }
      : actionNeeded
        ? {
            Icon: TriangleAlert,
            tone: "destructive",
            title: "Action needed",
            body:
              fixCount === 1
                ? "1 document needs to be uploaded again. Review continues once you resubmit."
                : `${fixCount} documents need to be uploaded again. Review continues once you resubmit.`,
          }
        : {
            Icon: Clock,
            tone: "warning",
            title: "Documents under review",
            body: "Our team is checking your documents. This usually takes 24–48 hours. We'll notify you once it's done.",
          }

  const reviewStep: StepState = approved
    ? "done"
    : rejected
      ? "failed"
      : actionNeeded
        ? "failed"
        : "current"
  const steps: { title: string; detail: string; state: StepState }[] = [
    { title: "Account created", detail: "Mobile number verified", state: "done" },
    {
      title: "Documents submitted",
      detail: formatWhen(state.submittedAt),
      state: "done",
    },
    {
      title: "Admin review",
      detail: approved
        ? `Verified ${formatWhen(state.reviewedAt)}`
        : rejected
          ? "Not approved"
          : actionNeeded
            ? "Waiting for re-upload"
            : "In progress",
      state: reviewStep,
    },
    {
      title: "Ready to drive",
      detail: approved ? "Go on duty from the Duty tab" : "After approval",
      state: approved ? "done" : "todo",
    },
  ]

  const callHelpline = () => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)

  const onBack = () => {
    if (openedFromSettings) return router.back()
    Alert.alert("Sign out?", "You can sign in again to check your status.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        onPress: async () => {
          await signOut()
          router.replace("/login")
        },
      },
    ])
  }

  const applyAgain = () =>
    Alert.alert(
      "Apply again?",
      "You'll upload all documents again for a new review.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Apply Again",
          onPress: () => {
            startApplication()
            router.replace("/rider-documents")
          },
        },
      ]
    )

  const footer = approved ? (
    openedFromSettings ? undefined : (
      <Button
        label="Start Driving"
        variant="success"
        onPress={() => router.replace("/duty")}
      />
    )
  ) : actionNeeded ? (
    <Button
      label="Re-upload Documents"
      onPress={() => router.push("/rider-documents")}
    />
  ) : rejected ? (
    <Button label="Apply Again" variant="outline" onPress={applyAgain} />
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
          title={approved && openedFromSettings ? "My Documents" : "Verification Status"}
          subtitle={`Application #${state.applicationId}`}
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
        <Text style={styles.sectionTitle}>Documents</Text>
        <Card style={styles.docs}>
          {REQUIRED_DOCUMENTS.map((d, i) => {
            const doc = state.docs[d.type]
            const status = docStatusLabel(doc.status)
            return (
              <View
                key={d.type}
                style={[styles.docRow, i > 0 && styles.divider]}
              >
                <d.Icon size={20} color={colors.mutedForeground} />
                <View style={styles.docText}>
                  <Text style={styles.docTitle}>{d.title}</Text>
                  {doc.status === "rejected" && doc.reason && (
                    <Text style={styles.docReason}>{doc.reason}</Text>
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

      {__DEV__ && (
        <Card style={styles.dev}>
          <View style={styles.devHead}>
            <FlaskConical size={18} color={colors.mutedForeground} />
            <Text style={styles.devTitle}>Demo: admin decision (dev only)</Text>
          </View>
          <Text style={styles.meta}>
            Admins approve or reject on the web panel. These buttons stand in
            for that until the backend is connected.
          </Text>
          <Button label="Approve all" variant="secondary" onPress={mock.approveAll} />
          <Button
            label="Reject driving licence"
            variant="secondary"
            onPress={() =>
              mock.rejectDocument(
                "driving_license",
                "Photo is blurry; licence number can't be read."
              )
            }
          />
          <Button
            label="Reject application"
            variant="secondary"
            onPress={() =>
              mock.rejectApplication(
                "The vehicle RC does not match the vehicle number in your application."
              )
            }
          />
        </Card>
      )}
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
  dev: { gap: 10, borderStyle: "dashed" },
  devHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  devTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.mutedForeground,
  },
}))
