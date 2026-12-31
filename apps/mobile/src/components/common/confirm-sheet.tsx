import type { LucideIcon } from "lucide-react-native"
import { Modal, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { Button } from "@/components/ui/button"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Props = {
  visible: boolean
  icon: LucideIcon
  title: string
  message?: string
  /** What is being confirmed, e.g. City → Yavatmal. */
  details?: { label: string; value: string }[]
  /** Short points the person should know before saying yes. */
  notes?: { icon: LucideIcon; text: string }[]
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  /** The action is running: the sheet stays open and can't be closed. */
  loading?: boolean
  /** Why the last try failed; shown above the buttons. */
  error?: string | null
}

/** Asks before an important action, in a sheet from the bottom. */
export function ConfirmSheet({
  visible,
  icon: Icon,
  title,
  message,
  details = [],
  notes = [],
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  loading = false,
  error,
}: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const close = () => {
    if (!loading) onCancel()
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.container}>
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}
          accessibilityViewIsModal
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            bounces={false}
          >
            <View style={styles.icon}>
              <Icon size={28} color={colors.primary} />
            </View>
            <View style={styles.heading}>
              <Text style={styles.title} accessibilityRole="header">
                {title}
              </Text>
              {message ? <Text style={styles.message}>{message}</Text> : null}
            </View>

            {details.length > 0 ? (
              <View style={styles.details}>
                {details.map((d, i) => (
                  <View
                    key={d.label}
                    style={[styles.detail, i > 0 && styles.divider]}
                    accessible
                    accessibilityLabel={`${d.label}: ${d.value}`}
                  >
                    <Text style={styles.label}>{d.label}</Text>
                    <Text style={styles.value}>{d.value}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {notes.map((n) => (
              <View key={n.text} style={styles.note}>
                <n.icon size={18} color={colors.mutedForeground} />
                <Text style={styles.noteText}>{n.text}</Text>
              </View>
            ))}
          </ScrollView>

          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label={confirmLabel}
              onPress={onConfirm}
              loading={loading}
            />
            <Button
              label={cancelLabel}
              variant="secondary"
              onPress={close}
              disabled={loading}
            />
          </View>
        </View>
      </View>
    </Modal>
  )
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    width: "100%",
    maxWidth: 560,
    maxHeight: "88%",
    alignSelf: "center",
    gap: 16,
    paddingTop: 24,
    paddingHorizontal: 16,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.card,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 16 },
  icon: {
    width: 56,
    height: 56,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  heading: { gap: 6 },
  title: {
    fontFamily: fonts.title,
    fontSize: 20,
    textAlign: "center",
    color: colors.foreground,
  },
  message: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    color: colors.mutedForeground,
  },
  details: {
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.blush,
  },
  detail: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
    paddingVertical: 12,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  label: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  value: {
    flex: 1,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    textAlign: "right",
    color: colors.foreground,
  },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  noteText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.foreground,
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    color: colors.destructive,
  },
  actions: { gap: 8 },
}))
