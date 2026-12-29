import {
  Banknote,
  Check,
  CircleAlert,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react-native"
import { type ComponentType, useRef, useState } from "react"
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native"

import { AppAlertHost } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import {
  METHOD_LABELS,
  payRideOnline,
  type PaymentMethod,
  type RidePaymentResult,
} from "@/features/payment/mock-gateway"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type IconType = ComponentType<{ size?: number; color?: string }>

const OPTIONS: { method: PaymentMethod; hint: string; Icon: IconType }[] = [
  { method: "upi", hint: "GPay, PhonePe, Paytm, BHIM", Icon: Smartphone },
  { method: "card", hint: "Debit or credit card", Icon: CreditCard },
  { method: "netbanking", hint: "All major Indian banks", Icon: Landmark },
  { method: "cash", hint: "Pay the driver directly", Icon: Banknote },
]

type Phase = "choose" | "processing" | "error"

/**
 * Pay Now checkout dialog for a completed trip: choose UPI / Card / Net Banking
 * (Razorpay, mock for now) or cash to the driver, then processing → done / error.
 */
export function PaymentSheet({
  visible,
  bookingId,
  amountPaise,
  amountLabel,
  onClose,
  onPaid,
}: {
  visible: boolean
  bookingId: string
  amountPaise: number
  amountLabel: string
  onClose: () => void
  onPaid: (result: RidePaymentResult) => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [method, setMethod] = useState<PaymentMethod>("upi")
  const [phase, setPhase] = useState<Phase>("choose")
  const [error, setError] = useState("")
  const [failNext, setFailNext] = useState(false)

  const processing = phase === "processing"
  // Synchronous guard: a fast double tap must not start two payments.
  const inFlight = useRef(false)

  const close = () => {
    if (processing) return // Never drop a payment that is in flight.
    setPhase("choose")
    onClose()
  }

  const confirmCash = () =>
    showAlert(
      "Paid the driver?",
      `Confirm only after you have handed ${amountLabel} to the driver.`,
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Yes, I Paid",
          onPress: () => onPaid({ method: "cash", paidAt: new Date() }),
        },
      ]
    )

  const pay = async () => {
    if (method === "cash") {
      confirmCash()
      return
    }
    if (inFlight.current) return
    inFlight.current = true
    setPhase("processing")
    try {
      const result = await payRideOnline({
        bookingId,
        amountPaise,
        method,
        simulateFailure: failNext,
      })
      setFailNext(false)
      setPhase("choose")
      onPaid(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed.")
      setPhase("error")
    } finally {
      inFlight.current = false
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      onRequestClose={close}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.header}>
            <View style={styles.flex}>
              <Text style={styles.title} accessibilityRole="header">
                Pay for your trip
              </Text>
              <Text style={styles.small}>Booking #{bookingId}</Text>
            </View>
            {!processing && (
              <PressableArea
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
              >
                <X size={20} color={colors.mutedForeground} />
              </PressableArea>
            )}
          </View>

          <View style={styles.amountBox}>
            <Text style={styles.small}>Amount to pay</Text>
            <Text style={styles.amount}>{amountLabel}</Text>
          </View>

          {processing ? (
            <View style={styles.state}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.stateTitle}>Processing payment…</Text>
              <Text style={[styles.small, styles.textCenter]}>
                Complete the payment in your {METHOD_LABELS[method]} app. Do not
                close this screen.
              </Text>
            </View>
          ) : phase === "error" ? (
            <View style={styles.state}>
              <CircleAlert size={36} color={colors.destructive} />
              <Text style={styles.stateTitle}>Payment failed</Text>
              <Text style={[styles.small, styles.textCenter]}>{error}</Text>
              <View style={styles.row}>
                <Button
                  label="Change Method"
                  variant="secondary"
                  onPress={() => setPhase("choose")}
                  style={styles.flex}
                />
                <Button label="Try Again" onPress={pay} style={styles.flex} />
              </View>
            </View>
          ) : (
            <>
              <View style={styles.options} accessibilityRole="radiogroup">
                {OPTIONS.map(({ method: m, hint, Icon }) => {
                  const active = m === method
                  return (
                    <PressableArea
                      key={m}
                      onPress={() => setMethod(m)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={`${METHOD_LABELS[m]}, ${hint}`}
                      style={[styles.option, active && styles.optionActive]}
                    >
                      <View style={styles.optionIcon}>
                        <Icon
                          size={20}
                          color={active ? colors.primary : colors.foreground}
                        />
                      </View>
                      <View style={styles.flex}>
                        <Text style={styles.optionLabel}>
                          {METHOD_LABELS[m]}
                        </Text>
                        <Text style={styles.small}>{hint}</Text>
                      </View>
                      {active && <Check size={20} color={colors.primary} />}
                    </PressableArea>
                  )
                })}
              </View>

              {method === "cash" ? (
                <Text style={styles.small}>
                  Hand {amountLabel} in cash (or UPI) to the driver, then
                  confirm here.
                </Text>
              ) : (
                <View style={styles.secure}>
                  <ShieldCheck size={16} color={colors.successText} />
                  <Text style={[styles.small, styles.flex]}>
                    Secure payment by Razorpay. Your card and UPI details are
                    never stored by us.
                  </Text>
                </View>
              )}

              <Button
                label={
                  method === "cash" ? "I Paid the Driver" : `Pay ${amountLabel}`
                }
                onPress={pay}
              />

              {__DEV__ && method !== "cash" && (
                <PressableArea
                  onPress={() => setFailNext((f) => !f)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: failNext }}
                  style={styles.dev}
                >
                  <Text style={styles.devText}>
                    Dev: next payment will {failNext ? "FAIL" : "succeed"} (tap
                    to change)
                  </Text>
                </PressableArea>
              )}
            </>
          )}
        </Pressable>
      </Pressable>
      <AppAlertHost />
    </Modal>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8, alignSelf: "stretch", marginTop: 8 },
  textCenter: { textAlign: "center" },
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    gap: 16,
    padding: 16,
    paddingBottom: 32,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.card,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontFamily: fonts.title, fontSize: 20, color: colors.foreground },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  amountBox: {
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  amount: { fontFamily: fonts.mono, fontSize: 26, color: colors.primary },
  options: { gap: 8 },
  option: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  optionActive: { borderColor: colors.primary, backgroundColor: colors.blush },
  optionIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.secondary,
  },
  optionLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 15,
    color: colors.foreground,
  },
  secure: { flexDirection: "row", alignItems: "center", gap: 8 },
  state: { alignItems: "center", gap: 8, paddingVertical: 16 },
  stateTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  dev: { minHeight: 40, alignItems: "center", justifyContent: "center" },
  devText: { fontFamily: fonts.mono, fontSize: 12, color: colors.warning },
}))
