import { Image } from "expo-image"
import { Camera, FileText, Images } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { Badge, Button, Card } from "@/components/ui"
import { formatWhen, type UploadItem } from "@/features/rider/documents"
import type { UploadSource } from "@/features/rider/pick-document"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import type {
  PickedFile,
  ReviewItem,
  ReviewStatus,
} from "@/services/driver-application"

type Tone = "primary" | "success" | "neutral" | "destructive"

/** `submitted`: the application is with the NGO, so uploads are being checked. */
export const reviewLabel = (
  status: ReviewStatus,
  submitted: boolean
): { label: string; tone: Tone } =>
  status === "missing"
    ? { label: "Required", tone: "primary" }
    : status === "verified"
      ? { label: "Verified", tone: "success" }
      : status === "rejected"
        ? { label: "Rejected", tone: "destructive" }
        : submitted
          ? { label: "Under review", tone: "neutral" }
          : { label: "Uploaded", tone: "success" }

/** One required file: status, rejection reason and upload buttons. */
export function DocumentCard({
  doc,
  value,
  preview,
  onPick,
  busy,
  disabledText,
  error,
}: {
  doc: UploadItem
  value: ReviewItem
  /** The file just uploaded from this phone. */
  preview?: PickedFile
  onPick: (source: UploadSource) => void
  busy?: boolean
  /** Why it can't be uploaded yet. */
  disabledText?: string
  error?: string
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { Icon } = doc
  const [replacing, setReplacing] = useState(false)
  const status = reviewLabel(value.status, false)
  const needed = value.status === "missing" || value.status === "rejected"
  const isPdf = preview?.mimeType === "application/pdf"

  const choose = (source: UploadSource) => {
    setReplacing(false)
    onPick(source)
  }

  return (
    <Card style={[value.status === "rejected" && styles.rejectedCard]}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Icon size={22} color={colors.primary} />
        </View>
        <View style={styles.headText}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{doc.title}</Text>
            <Badge label={status.label} tone={status.tone} />
          </View>
          <Text style={styles.hint}>{doc.hint}</Text>
        </View>
      </View>

      {value.id && value.status !== "rejected" ? (
        <View style={styles.file}>
          {preview && !isPdf ? (
            <Image
              source={{ uri: preview.uri }}
              style={styles.thumb}
              contentFit="cover"
              accessibilityLabel={`${doc.title} preview`}
            />
          ) : (
            <View style={styles.thumb}>
              <FileText size={22} color={colors.mutedForeground} />
            </View>
          )}
          <View style={styles.fileText}>
            <Text style={styles.fileName} numberOfLines={1}>
              {preview?.name ?? "Saved with the NGO"}
            </Text>
            <Text style={styles.meta}>
              Uploaded {formatWhen(value.uploadedAt)}
            </Text>
          </View>
          {!busy && !replacing ? (
            <Button
              label="Replace"
              variant="ghost"
              onPress={() => setReplacing(true)}
            />
          ) : null}
        </View>
      ) : null}

      {value.status === "rejected" && (
        <View style={styles.reason}>
          <Text style={styles.reasonTitle}>Rejected by admin</Text>
          <Text style={styles.reasonBody}>
            {value.reason ?? "This document could not be verified."} Please
            upload a new one.
          </Text>
        </View>
      )}

      {busy ? (
          <ActivityIndicator
            color={colors.primary}
            accessibilityLabel={`Uploading ${doc.title}`}
          />
        ) : disabledText ? (
          <Text style={styles.hint}>{disabledText}</Text>
        ) : needed || replacing ? (
          <View style={styles.sources}>
            <Button
              label="Camera"
              variant="secondary"
              icon={<Camera size={18} color={colors.foreground} />}
              onPress={() => choose("camera")}
              style={styles.source}
            />
            <Button
              label="Gallery"
              variant="secondary"
              icon={<Images size={18} color={colors.foreground} />}
              onPress={() => choose("gallery")}
              style={styles.source}
            />
            {doc.allowPdf && (
              <Button
                label="PDF"
                variant="secondary"
                icon={<FileText size={18} color={colors.foreground} />}
                onPress={() => choose("pdf")}
                style={styles.source}
              />
            )}
          </View>
        ) : null}

      {error && <Text style={styles.error}>{error}</Text>}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  rejectedCard: { borderColor: colors.destructive },
  head: { flexDirection: "row", gap: 12 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, gap: 4 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
    flexShrink: 1,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  file: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: colors.blush,
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  fileText: { flex: 1, gap: 2 },
  fileName: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
  reason: {
    gap: 2,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
  },
  reasonTitle: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    color: colors.destructive,
  },
  reasonBody: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.foreground,
  },
  sources: { flexDirection: "row", gap: 8 },
  source: { flex: 1, minHeight: 48, paddingHorizontal: 8 },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
}))
