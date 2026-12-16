import { router } from "expo-router"
import { Check, KeyRound, Phone, Route, Star } from "lucide-react-native"
import { ActivityIndicator, Alert, Linking, Text, View } from "react-native"

import { callSos, SOS_NUMBER } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { AMBULANCE_TYPE_LABELS } from "@/features/ambulance/ambulance-types"
import { etaMinutes, formatKm } from "@/features/ambulance/geo"
import type { Ambulance } from "@/features/ambulance/mock-ambulances"
import type { DispatchState } from "@/features/ambulance/use-mock-dispatch"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

function call(phone: string) {
  Linking.openURL(`tel:${phone}`).catch(() =>
    Alert.alert("Unable to place call", `Please dial ${phone}.`)
  )
}

/* ---------------- Idle: one tap to request the nearest ambulance ---------------- */

export function RequestPanel({
  available,
  nearestKm,
  onRequest,
}: {
  available: number
  nearestKm?: number
  onRequest: () => void
}) {
  const styles = useStyles()
  const hasNearby = available > 0 && nearestKm !== undefined

  return (
    <View style={styles.body}>
      <View>
        <Text style={styles.heading}>Book an ambulance</Text>
        <Text style={styles.muted}>
          {available} ambulance{available === 1 ? "" : "s"} available near you
        </Text>
      </View>

      {hasNearby ? (
        <View style={styles.nearest}>
          <View style={styles.flex}>
            <Text style={styles.small}>Nearest ambulance</Text>
            <Text style={styles.optionTitle}>{formatKm(nearestKm)} away</Text>
          </View>
          <Text style={styles.eta}>{etaMinutes(nearestKm)} min</Text>
        </View>
      ) : (
        <Text style={styles.muted}>
          No ambulance is free nearby right now. Call {SOS_NUMBER} for help.
        </Text>
      )}

      <Button
        label="Request Ambulance"
        onPress={onRequest}
        disabled={!hasNearby}
      />
      <Text style={[styles.small, styles.centerText]}>
        Goes straight to the nearest free driver. Fare is confirmed by the
        driver at pickup.
      </Text>
      <PressableArea onPress={callSos} style={styles.center} hitSlop={8}>
        <Text style={styles.link}>Can't wait? Call {SOS_NUMBER} emergency</Text>
      </PressableArea>
    </View>
  )
}

/* ---------------- Requested / offering: finding a driver ---------------- */

export function Searching({
  state,
  onCancel,
}: {
  state: Extract<DispatchState, { status: "requested" | "offering" }>
  onCancel: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const line =
    state.status === "requested"
      ? "Sending your request…"
      : `Notifying ${state.offeredTo.length} nearest driver${state.offeredTo.length === 1 ? "" : "s"} (round ${state.wave})`

  return (
    <View style={styles.body}>
      <View style={styles.row}>
        <ActivityIndicator color={colors.primary} />
        <View style={styles.flex}>
          <Text style={styles.heading}>Finding your ambulance</Text>
          <Text style={styles.muted}>{line}</Text>
        </View>
      </View>
      {state.status === "offering" && (
        <View style={styles.list}>
          {state.offeredTo.map((a) => (
            <Text key={a.id} style={styles.small}>
              • {a.vehicleNumber} · {AMBULANCE_TYPE_LABELS[a.type]}
            </Text>
          ))}
          {state.declined > 0 && (
            <Text style={styles.small}>
              {state.declined} driver{state.declined === 1 ? "" : "s"} busy,
              trying the next nearest.
            </Text>
          )}
        </View>
      )}
      <Text style={styles.small}>
        The first driver to accept gets your booking. Stay on this screen.
      </Text>
      <Button label="Cancel Request" variant="outline" onPress={onCancel} />
    </View>
  )
}

/* ---------------- Accepted / arriving / arrived ---------------- */

const STEPS = ["Requested", "Accepted", "Arriving", "Arrived"] as const

export function Trip({
  state,
  onCancel,
  onDone,
}: {
  state: Extract<DispatchState, { status: "accepted" | "arrived_at_pickup" }>
  onCancel: () => void
  onDone: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const arrived = state.status === "arrived_at_pickup"
  const step = arrived ? 3 : state.remainingKm < 0.3 ? 2 : 1

  return (
    <View style={styles.body}>
      <View>
        <Text style={styles.heading}>
          {arrived ? "Your ambulance has arrived" : "Ambulance on the way"}
        </Text>
        <Text style={styles.muted}>
          {arrived
            ? "Please meet the driver at your pickup point."
            : `${etaMinutes(state.remainingKm)} min away · ${formatKm(state.remainingKm)}`}
        </Text>
      </View>

      <Timeline current={step} />

      <DriverCard driver={state.driver} />

      <Button
        label={`Trip OTP ${state.otp} · Details`}
        variant="ghost"
        icon={<KeyRound size={16} color={colors.primary} />}
        onPress={() => router.push("/ambulance-assigned")}
      />

      {arrived ? (
        <Button label="Done" onPress={onDone} />
      ) : (
        <View style={styles.row}>
          <Button
            label="Call Driver"
            variant="secondary"
            onPress={() => call(state.driver.driverPhone)}
            icon={<Phone size={16} color={colors.foreground} />}
            style={styles.flex}
          />
          <Button
            label="Cancel"
            variant="outline"
            onPress={onCancel}
            style={styles.flex}
          />
        </View>
      )}
    </View>
  )
}

function Timeline({ current }: { current: number }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.timeline}>
      {STEPS.map((label, i) => {
        const done = i <= current
        return (
          <View key={label} style={styles.step}>
            <View style={[styles.dot, done && styles.dotDone]}>
              {done && (
                <Check
                  size={12}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              )}
            </View>
            <Text style={[styles.stepLabel, done && styles.stepLabelDone]}>
              {label}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

function DriverCard({ driver }: { driver: Ambulance }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const initials = driver.driverName
    .split(" ")
    .map((p) => p[0])
    .join("")
  return (
    <View style={styles.driver}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.optionTitle}>{driver.driverName}</Text>
        <Text style={styles.small}>{AMBULANCE_TYPE_LABELS[driver.type]}</Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.plate}>{driver.vehicleNumber}</Text>
        <View style={styles.rating}>
          <Star size={12} color={colors.warning} fill={colors.warning} />
          <Text style={styles.small}>{driver.rating.toFixed(1)}</Text>
        </View>
      </View>
    </View>
  )
}

/* ---------------- OTP verified: heading to hospital ---------------- */

export function EnRoute({
  state,
}: {
  state: Extract<DispatchState, { status: "in_progress" }>
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const reached = state.remainingKm < 0.05
  return (
    <View style={styles.body}>
      <View>
        <Text style={styles.heading}>
          {reached ? "Reached the hospital" : "On the way to the hospital"}
        </Text>
        <Text style={styles.muted}>
          {reached
            ? state.hospital.name
            : `${etaMinutes(state.remainingKm)} min to ${state.hospital.name} · ${formatKm(state.remainingKm)} left`}
        </Text>
      </View>
      <DriverCard driver={state.driver} />
      <Button
        label="Open Live Tracking"
        icon={<Route size={18} color={colors.primaryForeground} />}
        onPress={() => router.push("/trip-tracking")}
      />
    </View>
  )
}

/* ---------------- No driver accepted ---------------- */

export function NoRider({
  onRetry,
  onClose,
}: {
  onRetry: () => void
  onClose: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.body}>
      <View>
        <Text style={styles.heading}>No driver available</Text>
        <Text style={styles.muted}>
          All nearby ambulances are busy. Our team has been alerted and will
          assign one manually.
        </Text>
      </View>
      <Button
        label={`Call ${SOS_NUMBER} Now`}
        onPress={callSos}
        icon={<Phone size={16} color={colors.primaryForeground} />}
      />
      <View style={styles.row}>
        <Button
          label="Try Again"
          variant="secondary"
          onPress={onRetry}
          style={styles.flex}
        />
        <Button
          label="Close"
          variant="outline"
          onPress={onClose}
          style={styles.flex}
        />
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  body: { gap: 14 },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  center: { alignItems: "center", minHeight: 36, justifyContent: "center" },
  heading: { fontFamily: fonts.title, fontSize: 20, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
  },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.primary,
    textDecorationLine: "underline",
  },
  optionTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  centerText: { textAlign: "center" },
  nearest: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.blush,
  },
  right: { alignItems: "flex-end", gap: 2 },
  eta: { fontFamily: fonts.mono, fontSize: 16, color: colors.foreground },
  list: {
    gap: 4,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.blush,
  },
  timeline: { flexDirection: "row", justifyContent: "space-between" },
  step: { alignItems: "center", gap: 4, flex: 1 },
  dot: {
    width: 22,
    height: 22,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  dotDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepLabel: {
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: colors.mutedForeground,
  },
  stepLabelDone: { color: colors.foreground },
  driver: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: fonts.titleSemi,
    fontSize: 15,
    color: colors.primary,
  },
  plate: { fontFamily: fonts.mono, fontSize: 13, color: colors.foreground },
  rating: { flexDirection: "row", alignItems: "center", gap: 4 },
}))
