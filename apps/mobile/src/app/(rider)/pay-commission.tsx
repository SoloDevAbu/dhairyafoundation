import { StatusBar } from "expo-status-bar"
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Info,
  ShieldCheck,
} from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { HelplineButton } from "@/components/ambulance"
import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { inrExactFromPaise } from "@/features/booking/fare"
import { formatIstTime, relativeIstDate } from "@/features/booking/schedule"
import { useRider } from "@/features/rider/rider-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import {
  type CommissionPayment,
  createCommissionOrder,
  listCommissionPayments,
  MIN_ONLINE_PAISE,
  openCommissionCheckout,
} from "@/services/commission"

type Notice = { tone: "info" | "error"; title: string; text: string }

const NOTICES = {
  demo: {
    tone: "info",
    title: "Test mode: payment window is off",
    text: "Your dues were checked with the server, but no money was taken. Online payment starts when the NGO turns on Razorpay.",
  },
  unavailable: {
    tone: "info",
    title: "Online payment is not ready yet",
    text: "No money was taken. Please call the helpline to pay your dues.",
  },
  closed: {
    tone: "info",
    title: "Payment not completed",
    text: "You closed the payment window. If money left your account, wait a few minutes before you try again.",
  },
  changed: {
    tone: "info",
    title: "Your dues have changed",
    text: "Please check the new amount, then pay again.",
  },
} satisfies Record<string, Notice>

const STATUS_BADGE: Record<
  CommissionPayment["status"],
  { label: string; tone: "success" | "neutral" | "destructive" }
> = {
  paid: { label: "Paid", tone: "success" },
  processing: { label: "Processing", tone: "neutral" },
  failed: { label: "Failed", tone: "destructive" },
  refunded: { label: "Refunded", tone: "neutral" },
}

const trips = (n: number) => `${n} cash trip${n === 1 ? "" : "s"}`

/**
 * Pay Commission: the driver pays the NGO its full commission on cash trips.
 * A payment counts only once the server has confirmed it.
 */
export default function PayCommissionScreen() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { context } = useAuth()
  const { eligibility, error, refresh } = useRider()
  const [paying, setPaying] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  /** Settlement whose checkout is finished and that the server must confirm. */
  const [waitingFor, setWaitingFor] = useState<string | null>(null)
  // A fast double tap must not start two payments.
  const inFlight = useRef(false)

  const riderId = context?.rider?.id ?? null
  const history = useLoad(
    riderId,
    () => listCommissionPayments(riderId!),
    waitingFor ? 4_000 : 60_000
  )
  const payments = history.data ?? []
  const waited = payments.find((p) => p.id === waitingFor)
  const settled = waited?.status === "paid"
  const confirming =
    waitingFor !== null && (!waited || waited.status === "processing")
  const processing =
    confirming || payments.some((p) => p.status === "processing")

  // The server confirmed: load the new dues too.
  useEffect(() => {
    if (settled) void refresh()
  }, [settled, refresh])

  const dues = eligibility?.duesPaise ?? 0

  const pay = async () => {
    if (inFlight.current) return
    inFlight.current = true
    setPaying(true)
    setNotice(null)
    setWaitingFor(null)
    try {
      const order = await createCommissionOrder(dues)
      if (!order.ok) {
        setNotice({
          tone: "error",
          title: "Payment not started",
          text: order.message,
        })
        void refresh()
        return
      }
      // Never charge an amount the driver has not seen.
      if (order.data.amountPaise !== dues) {
        await refresh()
        setNotice(NOTICES.changed)
        return
      }
      const result = await openCommissionCheckout(order.data)
      if (result === "submitted") setWaitingFor(order.data.settlementId)
      else setNotice(NOTICES[result])
      void history.reload()
    } catch {
      setNotice({
        tone: "error",
        title: "Payment not completed",
        text: "Something went wrong. Check your payments below before you try again.",
      })
      void history.reload()
    } finally {
      inFlight.current = false
      setPaying(false)
    }
  }

  const payable = dues >= MIN_ONLINE_PAISE

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Pay Commission"
          subtitle="NGO commission on your cash trips"
        />
      }
      footer={
        payable ? (
          <Button
            label={
              processing
                ? "Payment is being confirmed"
                : `Pay ${inrExactFromPaise(dues)}`
            }
            loading={paying}
            disabled={processing}
            onPress={pay}
          />
        ) : undefined
      }
    >
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />

      {eligibility ? (
        <Card>
          <View style={styles.amountBox}>
            <Text style={styles.muted}>Commission due</Text>
            <Text style={styles.amount}>{inrExactFromPaise(dues)}</Text>
            <Text style={styles.muted}>
              {dues > 0
                ? `For ${trips(eligibility.unpaidCashRides)}. Requests pause at ${eligibility.maxUnpaidCashRides} unpaid trips.`
                : "Nothing to pay right now."}
            </Text>
          </View>
          {eligibility.duesBlocked ? (
            <Text style={styles.warning}>
              New requests are paused until your dues are paid.
            </Text>
          ) : null}
          {payable ? (
            <View style={styles.line}>
              <ShieldCheck size={16} color={colors.successText} />
              <Text style={[styles.muted, styles.flex]}>
                You pay the full amount through Razorpay. We never store your
                card or UPI details.
              </Text>
            </View>
          ) : dues > 0 ? (
            <Text style={styles.muted}>
              Online payment starts from{" "}
              {inrExactFromPaise(MIN_ONLINE_PAISE)}.
            </Text>
          ) : null}
        </Card>
      ) : error ? (
        <Card>
          <Text style={styles.title}>Could not load your dues</Text>
          <Text style={styles.muted}>{error.message}</Text>
          <Button label="Try Again" onPress={refresh} />
        </Card>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}

      {confirming ? (
        <Card>
          <View style={styles.line} accessibilityLiveRegion="polite">
            <Clock size={20} color={colors.warning} />
            <View style={styles.flex}>
              <Text style={styles.title}>Confirming your payment…</Text>
              <Text style={styles.muted}>
                This can take a few minutes. You can leave this screen. Please
                do not pay again.
              </Text>
            </View>
          </View>
        </Card>
      ) : settled ? (
        <Card>
          <View style={styles.line} accessibilityLiveRegion="polite">
            <CircleCheck size={20} color={colors.successText} />
            <View style={styles.flex}>
              <Text style={styles.title}>Payment received</Text>
              <Text style={styles.muted}>
                {inrExactFromPaise(waited.amountPaise)} was paid to the NGO.
                Thank you.
              </Text>
            </View>
          </View>
        </Card>
      ) : waited?.status === "failed" ? (
        <NoticeCard
          notice={{
            tone: "error",
            title: "Payment failed",
            text: "Your dues are still open. If money left your account, call the helpline.",
          }}
        />
      ) : notice ? (
        <NoticeCard notice={notice} />
      ) : null}

      <View style={styles.section}>
        <Text style={styles.heading} accessibilityRole="header">
          Your Payments
        </Text>
        {history.loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : history.error && !history.data ? (
          <Card>
            <Text style={styles.muted}>{history.error.message}</Text>
            <Button
              label="Try Again"
              variant="secondary"
              onPress={history.reload}
            />
          </Card>
        ) : payments.length === 0 ? (
          <Card>
            <Text style={styles.muted}>
              No payments yet. Every commission payment is listed here.
            </Text>
          </Card>
        ) : (
          <Card style={styles.list}>
            {payments.map((p, i) => (
              <View
                key={p.id}
                style={[styles.payment, i > 0 && styles.divider]}
              >
                <View style={styles.flex}>
                  <Text style={styles.value}>
                    {inrExactFromPaise(p.amountPaise)}
                  </Text>
                  <Text style={styles.muted}>
                    {relativeIstDate(p.at)}, {formatIstTime(p.at)} ·{" "}
                    {p.online ? "Online" : "Recorded by NGO"}
                    {p.ridesCovered > 0 ? ` · ${trips(p.ridesCovered)}` : ""}
                  </Text>
                </View>
                <Badge {...STATUS_BADGE[p.status]} />
              </View>
            ))}
          </Card>
        )}
      </View>
    </ScreenContainer>
  )
}

function NoticeCard({ notice }: { notice: Notice }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const Icon = notice.tone === "error" ? CircleAlert : Info
  return (
    <Card>
      <View style={styles.line} accessibilityLiveRegion="polite">
        <Icon
          size={20}
          color={
            notice.tone === "error" ? colors.destructive : colors.foreground
          }
        />
        <View style={styles.flex}>
          <Text style={styles.title}>{notice.title}</Text>
          <Text style={styles.muted}>{notice.text}</Text>
        </View>
      </View>
      <HelplineButton />
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  section: { gap: 12 },
  heading: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  title: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  warning: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    lineHeight: 18,
    color: colors.destructive,
  },
  amountBox: {
    gap: 4,
    padding: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.secondary,
  },
  amount: { fontFamily: fonts.mono, fontSize: 28, color: colors.primary },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  list: { gap: 0, paddingVertical: 4 },
  payment: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  value: { fontFamily: fonts.mono, fontSize: 15, color: colors.foreground },
}))
