import {
  COMPLAINT_CATEGORIES,
  type ComplaintCategory,
  type ComplaintStatus,
} from "@workspace/shared/constants"
import { submitComplaintSchema } from "@workspace/shared/schemas"
import { useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Badge, Button, Card, Input, Select } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { AuthGate } from "@/features/auth/auth-gate"
import { formatIstDate } from "@/features/booking/schedule"
import { showAlert } from "@/lib/app-alert"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import {
  type Complaint,
  getMyComplaints,
  submitComplaint,
} from "@/services/complaints"

const CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  overcharging: "Asked for extra money",
  rider_behavior: "Driver behaviour",
  delay: "Late or did not come",
  safety: "Safety problem",
  vehicle_condition: "Ambulance condition",
  other: "Something else",
}

const STATUS: Record<
  ComplaintStatus,
  { label: string; tone: "primary" | "success" | "neutral" }
> = {
  open: { label: "Received", tone: "primary" },
  in_review: { label: "Checking", tone: "primary" },
  resolved: { label: "Resolved", tone: "success" },
  dismissed: { label: "Closed", tone: "neutral" },
}

type Errors = { category?: string; description?: string }

/**
 * Complaints, for passengers and drivers: send one (linked to a trip when
 * opened from it) and see the NGO's status and answer.
 */
export default function ComplaintScreen() {
  return (
    <AuthGate>
      <Complaints />
    </AuthGate>
  )
}

function Complaints() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>()
  const userId = useAuth().session?.user.id ?? null
  const mine = useLoad(userId, () => getMyComplaints(userId!))
  const [category, setCategory] = useState<ComplaintCategory>()
  const [description, setDescription] = useState("")
  const [errors, setErrors] = useState<Errors>({})
  const [sending, setSending] = useState(false)

  const send = async () => {
    const parsed = submitComplaintSchema.safeParse({
      booking_id: bookingId ?? null,
      category,
      description,
    })
    if (!parsed.success) {
      const bad = (key: string) =>
        parsed.error.issues.some((i) => i.path[0] === key)
      setErrors({
        category: bad("category") ? "Please choose the problem." : undefined,
        description: bad("description")
          ? "Please write what happened (at least 10 letters)."
          : undefined,
      })
      if (bad("booking_id")) {
        showAlert("Not sent", "Please open this from your trip again.")
      }
      return
    }
    setErrors({})
    setSending(true)
    const result = await submitComplaint(parsed.data)
    await mine.reload()
    setSending(false)
    if (!result.ok) {
      showAlert(
        "Not sent",
        result.code === "NETWORK"
          ? "We couldn't confirm it was sent. Check the list below before trying again."
          : result.message
      )
      return
    }
    setCategory(undefined)
    setDescription("")
    showAlert(
      "Complaint sent",
      "Our team will check it and reply here.",
      undefined,
      "success"
    )
  }

  return (
    <ScreenContainer header={<ScreenHeader title="Complaints" />}>
      <Card>
        <Text style={styles.title}>Report a problem</Text>
        <Text style={styles.muted}>
          {bookingId
            ? "This complaint will be linked to your trip."
            : "For a problem with a trip, open that trip and tap Report a Problem."}
        </Text>
        <Select
          label="What went wrong?"
          value={category}
          options={COMPLAINT_CATEGORIES}
          labels={CATEGORY_LABELS}
          placeholder="Choose the problem"
          onChange={(c) => {
            setCategory(c)
            setErrors((e) => ({ ...e, category: undefined }))
          }}
          error={errors.category}
        />
        <Input
          label="What happened?"
          value={description}
          onChangeText={(t) => {
            setDescription(t)
            setErrors((e) => ({ ...e, description: undefined }))
          }}
          placeholder="Tell us in your own words"
          multiline
          maxLength={2000}
          error={errors.description}
          style={styles.description}
        />
        <Button label="Send Complaint" onPress={send} loading={sending} />
      </Card>

      <Text style={styles.title}>Your complaints</Text>
      {mine.loading ? <ActivityIndicator color={colors.primary} /> : null}
      {mine.error ? (
        <Card>
          <Text style={styles.muted}>{mine.error.message}</Text>
          <Button label="Try Again" variant="secondary" onPress={mine.reload} />
        </Card>
      ) : null}
      {mine.data?.length === 0 ? (
        <Text style={styles.muted}>You have not sent any complaints.</Text>
      ) : null}
      {mine.data?.map((c) => (
        <ComplaintCard key={c.id} complaint={c} />
      ))}
    </ScreenContainer>
  )
}

function ComplaintCard({ complaint: c }: { complaint: Complaint }) {
  const styles = useStyles()
  return (
    <Card>
      <View style={styles.between}>
        <Text style={styles.name}>{CATEGORY_LABELS[c.category]}</Text>
        <Badge tone={STATUS[c.status].tone} label={STATUS[c.status].label} />
      </View>
      <Text style={styles.muted}>{formatIstDate(Date.parse(c.createdAt))}</Text>
      <Text style={styles.body}>{c.description}</Text>
      {c.answer ? (
        <Text style={styles.body}>
          <Text style={styles.name}>Our answer: </Text>
          {c.answer}
        </Text>
      ) : null}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  name: {
    flexShrink: 1,
    fontFamily: fonts.bodySemi,
    fontSize: 15,
    color: colors.foreground,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  description: { minHeight: 110, textAlignVertical: "top" },
}))
