import { Image } from "expo-image"
import { Camera, FileText, Images, X } from "lucide-react-native"
import { ActivityIndicator, Text, View } from "react-native"

import { Badge, Button, Card, PressableArea } from "@/components/ui"
import {
  formatBytes,
  type RequiredDocument,
} from "@/features/rider/documents"
import type { UploadSource } from "@/features/rider/pick-document"
import type { DocStatus, RiderDoc } from "@/features/rider/verification-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const STATUS: Record<
  DocStatus,
  { label: string; tone: "primary" | "success" | "neutral" | "destructive" }
> = {
  missing: { label: "Required", tone: "primary" },
  ready: { label: "Uploaded", tone: "success" },
  pending: { label: "Under review", tone: "neutral" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Rejected", tone: "destructive" },
}

export const docStatusLabel = (s: DocStatus) => STATUS[s]

/** One required document: status, uploaded file, rejection reason and upload buttons. */
export function DocumentCard({
  doc,
  value,
  onPick,
  onRemove,
  busy,
  error,
}: {
  doc: RequiredDocument
  value: RiderDoc
  onPick: (source: UploadSource) => void
  onRemove: () => void
  busy?: boolean
  error?: string
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { Icon } = doc
  const status = STATUS[value.status]
  const canUpload = value.status === "missing" || value.status === "rejected"
  const file = value.file
  const isPdf = file?.mimeType === "application/pdf"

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

      {file && (
        <View style={styles.file}>
          {isPdf ? (
            <View style={styles.thumb}>
              <FileText size={22} color={colors.mutedForeground} />
            </View>
          ) : (
            <Image
              source={{ uri: file.uri }}
              style={styles.thumb}
              contentFit="cover"
              accessibilityLabel={`${doc.title} preview`}
            />
          )}
          <View style={styles.fileText}>
            <Text style={styles.fileName} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={styles.meta}>
              {[isPdf ? "PDF" : "Image", formatBytes(file.sizeBytes)]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          {value.status === "ready" && (
            <PressableArea
              onPress={onRemove}
              style={styles.remove}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${doc.title}`}
            >
              <X size={18} color={colors.mutedForeground} />
            </PressableArea>
          )}
        </View>
      )}

      {value.status === "rejected" && (
        <View style={styles.reason}>
          <Text style={styles.reasonTitle}>Rejected by admin</Text>
          <Text style={styles.reasonBody}>
            {value.reason ?? "This document could not be verified."} Please
            upload a new one.
          </Text>
        </View>
      )}

      {canUpload &&
        (busy ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <View style={styles.sources}>
            <Button
              label="Camera"
              variant="secondary"
              icon={<Camera size={18} color={colors.foreground} />}
              onPress={() => onPick("camera")}
              style={styles.source}
            />
            <Button
              label="Gallery"
              variant="secondary"
              icon={<Images size={18} color={colors.foreground} />}
              onPress={() => onPick("gallery")}
              style={styles.source}
            />
            {doc.allowPdf && (
              <Button
                label="PDF"
                variant="secondary"
                icon={<FileText size={18} color={colors.foreground} />}
                onPress={() => onPick("pdf")}
                style={styles.source}
              />
            )}
          </View>
        ))}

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
  remove: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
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
