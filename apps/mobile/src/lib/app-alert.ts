import { Keyboard } from "react-native"

/**
 * The app's own pop-up, used instead of React Native's `Alert.alert` (which
 * shows the phone's default box). Same arguments; `AppAlertHost` draws it.
 */

export type AlertTone = "info" | "success" | "error" | "question" | "danger"

export type AlertButton = {
  text: string
  /** `cancel` = the safe way out; also used by the back button. */
  style?: "default" | "cancel" | "destructive"
  onPress?: () => unknown
}

export type AppAlert = {
  id: number
  title: string
  message?: string
  buttons: AlertButton[]
  tone: AlertTone
}

let nextId = 1
let queue: readonly AppAlert[] = []
/** Mounted hosts; the newest (inside the dialog on top) draws the pop-up. */
let hosts: readonly symbol[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

/** A single button reports a problem unless the caller sets another tone. */
const defaultTone = (buttons: AlertButton[]): AlertTone =>
  buttons.some((b) => b.style === "destructive")
    ? "danger"
    : buttons.length > 1
      ? "question"
      : "error"

/** Shows a pop-up. Several in a row are shown one after another. */
export function showAlert(
  title: string,
  message?: string,
  buttons: AlertButton[] = [{ text: "OK" }],
  tone: AlertTone = defaultTone(buttons)
) {
  Keyboard.dismiss()
  queue = [...queue, { id: nextId++, title, message, buttons, tone }]
  changed()
}

/** Closes the pop-up, then runs the button. A second tap does nothing. */
export function pressAlertButton(alert: AppAlert, button?: AlertButton) {
  if (!queue.some((a) => a.id === alert.id)) return
  queue = queue.filter((a) => a.id !== alert.id)
  changed()
  button?.onPress?.()
}

export function addAlertHost(host: symbol) {
  hosts = [...hosts, host]
  changed()
  return () => {
    hosts = hosts.filter((h) => h !== host)
    changed()
  }
}

export const currentAlert = (host: symbol): AppAlert | null =>
  hosts.at(-1) === host ? (queue[0] ?? null) : null

export function subscribeAlerts(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
