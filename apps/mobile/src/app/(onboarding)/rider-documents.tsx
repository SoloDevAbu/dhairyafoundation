import type { RiderDocumentType } from "@workspace/shared/constants"
import { router } from "expo-router"
import { Lock, ShieldCheck, TriangleAlert } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, Card } from "@/components/ui"
import { DocumentCard } from "@/features/rider/document-card"
import { REQUIRED_DOCUMENTS } from "@/features/rider/documents"
import { pickDocument, type UploadSource } from "@/features/rider/pick-document"
import { useRiderVerification } from "@/features/rider/verification-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

/**
 * Upload Documents: opened right after a new driver verifies their number, or from
 * Verification Status to replace rejected documents. All six are mandatory.
 */
export default function RiderDocumentsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { state, todo, complete, setFile, removeFile, submit } =
    useRiderVerification()
  const [busy, setBusy] = useState<RiderDocumentType>()
  const [errors, setErrors] = useState<
    Partial<Record<RiderDocumentType, string>>
  >({})
  const [submitting, setSubmitting] = useState(false)

  const total = REQUIRED_DOCUMENTS.length
  const done = total - todo.length
  const resubmit = state.approval === "pending"
  const rejected = REQUIRED_DOCUMENTS.filter(
    (d) => state.docs[d.type].status === "rejected"
  ).length
  // Rejected documents first, so the driver sees what to fix. Fixed on open so cards don't jump.
  const [docs] = useState(() =>
    [...REQUIRED_DOCUMENTS].sort(
      (a, b) =>
        Number(state.docs[b.type].status === "rejected") -
        Number(state.docs[a.type].status === "rejected")
    )
  )

  const onPick = async (type: RiderDocumentType, source: UploadSource) => {
    setBusy(type)
    try {
      const { file, error } = await pickDocument(type, source)
      setErrors((e) => ({ ...e, [type]: error }))
      if (file) setFile(type, file)
    } catch {
      setErrors((e) => ({
        ...e,
        [type]: "Couldn't open the file. Please try again.",
      }))
    } finally {
      setBusy(undefined)
    }
  }

  const onRemove = (type: RiderDocumentType, title: string) =>
    Alert.alert(`Remove ${title}?`, "You can upload it again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => removeFile(type) },
    ])

  const onSubmit = () =>
    Alert.alert(
      resubmit ? "Resubmit documents?" : "Submit for verification?",
      "Our team will check your documents, usually within 24–48 hours. You can't change them while they are being reviewed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Submit",
          onPress: () => {
            setSubmitting(true)
            // Mock upload: real app uploads to private Storage, then calls register_rider_document.
            setTimeout(() => {
              submit()
              setSubmitting(false)
              router.replace("/rider-verification")
            }, 900)
          },
        },
      ]
    )

  const onBack = () => {
    if (router.canGoBack()) return router.back()
    Alert.alert(
      "Leave for now?",
      "Your uploads are saved on this phone. Sign in again to finish.",
      [
        { text: "Stay", style: "cancel" },
        { text: "Leave", onPress: () => router.replace("/login") },
      ]
    )
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Upload Documents"
          subtitle={`Driver verification · ${done} of ${total} uploaded`}
          onBack={onBack}
        />
      }
      footer={
        <View style={styles.footer}>
          {!complete && (
            <Text style={styles.footerNote}>
              {todo.length === 1
                ? "Upload 1 more document to continue"
                : `Upload ${todo.length} more documents to continue`}
            </Text>
          )}
          <Button
            label={resubmit ? "Resubmit for Verification" : "Submit for Verification"}
            onPress={onSubmit}
            disabled={!complete}
            loading={submitting}
          />
        </View>
      }
    >
      <Card style={styles.intro}>
        <View style={styles.introRow}>
          <ShieldCheck size={24} color={colors.primary} />
          <Text style={styles.introTitle}>Required to drive with Dhairya</Text>
        </View>
        <Text style={styles.body}>
          All {total} documents are mandatory. An admin checks each one before
          you can go on duty and receive emergency rides.
        </Text>
        <View style={styles.progressTrack}>
          <View
            style={[styles.progressFill, { width: `${(done / total) * 100}%` }]}
          />
        </View>
        <Text style={styles.meta}>
          JPG, PNG, WebP or PDF · max 5 MB each · photos must be clear and
          readable
        </Text>
      </Card>

      {rejected > 0 && (
        <View style={styles.alert} accessibilityRole="alert">
          <TriangleAlert size={20} color={colors.destructive} />
          <Text style={styles.alertText}>
            {rejected === 1
              ? "1 document was rejected. Upload a new one and resubmit."
              : `${rejected} documents were rejected. Upload new ones and resubmit.`}
          </Text>
        </View>
      )}

      <View style={styles.list}>
        {docs.map((doc) => (
          <DocumentCard
            key={doc.type}
            doc={doc}
            value={state.docs[doc.type]}
            busy={busy === doc.type}
            error={errors[doc.type]}
            onPick={(source) => onPick(doc.type, source)}
            onRemove={() => onRemove(doc.type, doc.title)}
          />
        ))}
      </View>

      <View style={styles.privacy}>
        <Lock size={16} color={colors.mutedForeground} />
        <Text style={styles.meta}>
          Your documents are stored privately and are only seen by Dhairya
          Foundation admins.
        </Text>
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  intro: { backgroundColor: colors.blush, gap: 12 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  introTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
    flex: 1,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
    flex: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  alert: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.destructive,
    backgroundColor: colors.card,
  },
  alertText: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  list: { gap: 12 },
  privacy: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  footer: { gap: 8 },
  footerNote: {
    fontFamily: fonts.body,
    fontSize: 13,
    textAlign: "center",
    color: colors.mutedForeground,
  },
}))
