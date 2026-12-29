import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Info,
  type LucideIcon,
  TriangleAlert,
} from "lucide-react-native"
import { useEffect, useState, useSyncExternalStore } from "react"
import { Modal, Pressable, ScrollView, Text, View } from "react-native"

import { Button } from "@/components/ui/button"
import {
  addAlertHost,
  type AlertTone,
  currentAlert,
  pressAlertButton,
  subscribeAlerts,
} from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const ICONS: Record<AlertTone, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  error: CircleAlert,
  question: CircleHelp,
  danger: TriangleAlert,
}

/** Two buttons fit side by side only when both labels are short. */
const SHORT_LABEL = 13

/**
 * Draws `showAlert` pop-ups. One lives in the root layout. Put another inside
 * every `Modal` that can show a pop-up: iOS can't open one from behind it.
 */
export function AppAlertHost() {
  const styles = useStyles()
  const { colors } = useTheme()
  const [host] = useState(() => Symbol("alert-host"))
  useEffect(() => addAlertHost(host), [host])
  const read = () => currentAlert(host)
  const alert = useSyncExternalStore(subscribeAlerts, read, () => null)
  if (!alert) return null

  const { buttons, tone } = alert
  const Icon = ICONS[tone]
  const cancel = buttons.find((b) => b.style === "cancel")
  const actions = buttons.filter((b) => b !== cancel)
  const inRow =
    buttons.length === 2 &&
    cancel !== undefined &&
    buttons.every((b) => b.text.length <= SHORT_LABEL)
  // Back / tap outside = the safe answer. With only choices, one must be made.
  const dismiss = () => {
    const safe = cancel ?? (buttons.length === 1 ? buttons[0] : undefined)
    if (safe) pressAlertButton(alert, safe)
  }

  const actionButtons = actions.map((b) => (
    <Button
      key={b.text}
      label={b.text}
      variant={actions.length > 1 ? "outline" : "primary"}
      onPress={() => pressAlertButton(alert, b)}
      style={inRow && styles.flex}
    />
  ))
  const cancelButton = cancel ? (
    <Button
      key={cancel.text}
      label={cancel.text}
      variant={actions.length > 0 ? "secondary" : "primary"}
      onPress={() => pressAlertButton(alert, cancel)}
      style={inRow && styles.flex}
    />
  ) : null

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <View style={styles.container}>
        <Pressable
          style={styles.backdrop}
          onPress={dismiss}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          style={styles.card}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            bounces={false}
          >
            <View
              style={[styles.icon, tone === "success" && styles.iconSuccess]}
            >
              <Icon
                size={28}
                color={
                  tone === "success"
                    ? colors.successText
                    : tone === "info"
                      ? colors.foreground
                      : colors.primary
                }
              />
            </View>
            <Text style={styles.title} accessibilityRole="header">
              {alert.title}
            </Text>
            {alert.message ? (
              <Text
                style={[
                  styles.message,
                  alert.message.includes("\n") && styles.list,
                ]}
              >
                {alert.message}
              </Text>
            ) : null}
          </ScrollView>
          <View style={inRow ? styles.row : styles.stack}>
            {inRow
              ? [cancelButton, actionButtons]
              : [actionButtons, cancelButton]}
          </View>
        </View>
      </View>
    </Modal>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  container: { flex: 1, justifyContent: "center", padding: 24 },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
    alignSelf: "center",
    gap: 20,
    padding: 20,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { alignItems: "center", gap: 10 },
  icon: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  iconSuccess: { backgroundColor: colors.successSoft },
  title: {
    fontFamily: fonts.title,
    fontSize: 20,
    textAlign: "center",
    color: colors.foreground,
  },
  message: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    color: colors.mutedForeground,
  },
  list: { alignSelf: "stretch", textAlign: "left" },
  row: { flexDirection: "row", gap: 10 },
  stack: { gap: 10 },
}))
