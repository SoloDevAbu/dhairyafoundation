import {
  BLOOD_GROUPS,
  type BloodGroup,
  type BloodRequestUrgency,
} from "@workspace/shared/constants"
import { publicBloodRequestSchema } from "@workspace/shared/schemas"
import { router, useFocusEffect } from "expo-router"
import { CheckCircle2, ChevronRight, Minus, Phone, Plus } from "lucide-react-native"
import { useCallback, useState } from "react"
import { Linking, Text, View } from "react-native"

import { ScreenContainer, TabHeader } from "@/components/common"
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ChipGroup,
  Input,
  PressableArea,
} from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { DonorAlerts } from "@/features/blood/donor-alert-list"
import {
  BLOOD_STATUS_LABELS,
  BLOOD_STATUS_TONES,
} from "@/features/blood/status"
import { showAlert } from "@/lib/app-alert"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import {
  bloodRequestCode,
  createBloodRequest,
  getMyBloodRequests,
} from "@/services/blood"

/** Same fields, limits and wording as the website form (`/request-blood`). */
const MAX_UNITS = 20

/** Backend urgency values, most urgent first, with the website's labels. */
const URGENCIES = ["critical", "urgent", "normal"] as const satisfies readonly BloodRequestUrgency[]
const URGENCY_TEXT: Record<BloodRequestUrgency, string> = {
  critical: "Critical",
  urgent: "Within 24 hrs",
  normal: "Planned",
}
const URGENCY_HINT: Record<BloodRequestUrgency, string> = {
  critical: "Needed now: ICU, trauma or surgery",
  urgent: "Needed within the next 24 hours",
  normal: "Planned: more than a day away",
}

type Form = {
  patient_name: string
  blood_group?: BloodGroup
  units_required: number
  urgency?: BloodRequestUrgency
  hospital_name: string
  hospital_address: string
  requester_name: string
  requester_phone: string
  consent: boolean
}

type Errors = Partial<Record<keyof Form | "_root", string>>

const initial: Form = {
  patient_name: "",
  units_required: 1,
  hospital_name: "",
  hospital_address: "",
  requester_name: "",
  requester_phone: "",
  consent: false,
}

/** Plain wording for schema messages that are technical. */
const FRIENDLY: Partial<Record<keyof Form, string>> = {
  blood_group: "Please choose the blood group.",
  requester_phone: "Enter a valid 10-digit mobile number.",
  urgency: "Please choose the urgency level.",
}
const TECHNICAL = /E\.164|invalid option|expected/i

type Sent = {
  id: string
  notified: number
  broadcasted: boolean
  group: BloodGroup
  units: number
}

/** Blood tab: request blood. Same backend as the website; admins see it at once. */
export default function BloodScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const [form, setForm] = useState<Form>(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState<Sent | null>(null)

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const submit = async () => {
    if (loading) return
    const parsed = publicBloodRequestSchema.safeParse({
      requester_name: form.requester_name,
      requester_phone: form.requester_phone,
      patient_name: form.patient_name,
      blood_group: form.blood_group,
      units_required: form.units_required,
      urgency: form.urgency,
      hospital_name: form.hospital_name,
      hospital_address: form.hospital_address,
    })
    const next: Errors = {}
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Form
        next[key] ??= TECHNICAL.test(issue.message)
          ? (FRIENDLY[key] ?? issue.message)
          : issue.message
      }
    }
    if (!form.urgency) next.urgency = FRIENDLY.urgency
    if (!form.consent) next.consent = "Please confirm this is a genuine requirement."
    setErrors(next)
    if (!parsed.success || Object.keys(next).length > 0) {
      showAlert("Check the form", "Some required fields are missing or invalid.")
      return
    }

    setLoading(true)
    const result = await createBloodRequest(parsed.data)
    setLoading(false)
    if (!result.ok) {
      setErrors({ ...result.fieldErrors, _root: result.message })
      return
    }
    const broadcast = result.data.emergency_broadcast
    setSent({
      id: result.data.blood_request_id,
      notified: broadcast?.notified_users_count ?? 0,
      broadcasted: broadcast?.broadcasted ?? false,
      group: parsed.data.blood_group,
      units: parsed.data.units_required,
    })
  }

  if (sent) {
    const shortId = bloodRequestCode(sent.id)
    return (
      <ScreenContainer inTabs>
        <View style={styles.done}>
          <CheckCircle2 size={56} color={colors.success} />
          <Text style={styles.doneTitle}>Request sent</Text>
          <Badge label={`Request ${shortId}`} />
          <Text style={styles.doneText}>
            {sent.broadcasted
              ? `We alerted ${sent.notified} matching ${sent.group} donor${sent.notified === 1 ? "" : "s"}. Donors who can help will call ${form.requester_name} on +91 ${form.requester_phone}.`
              : `Our team has your request for ${sent.units} unit${sent.units === 1 ? "" : "s"} of ${sent.group} and will contact donors and call you on +91 ${form.requester_phone}.`}
          </Text>
          <Text style={styles.doneText}>
            Our team follows up on every request. For anything urgent, call the
            helpline.
          </Text>
        </View>
        <Button
          label="See Request Status"
          onPress={() =>
            router.push({
              pathname: "/blood-request/[id]",
              params: { id: sent.id },
            })
          }
        />
        <Button
          label="Call Helpline"
          variant="secondary"
          icon={<Phone size={16} color={colors.foreground} />}
          onPress={() => Linking.openURL(`tel:${NGO_HELPLINE_E164}`)}
        />
        <Button
          label="New Request"
          variant="ghost"
          onPress={() => {
            setSent(null)
            setForm(initial)
            setErrors({})
          }}
        />
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer inTabs>
      <TabHeader
        title="Need Blood Urgently?"
        subtitle="Submit a request and we alert matching donors near the hospital."
      />

      <DonorAlerts />
      <MyRequests />

      <Card>
        <Input
          label="Patient name"
          required
          value={form.patient_name}
          onChangeText={(t) => set("patient_name", t)}
          placeholder="e.g. Suresh Verma"
          error={errors.patient_name}
        />

        <View style={styles.group}>
          <Text style={styles.label}>
            Blood group needed<Text style={styles.req}>*</Text>
          </Text>
          <ChipGroup
            options={BLOOD_GROUPS}
            value={form.blood_group}
            onChange={(g) => set("blood_group", g)}
            error={!!errors.blood_group}
            accessibilityLabel="Blood group needed"
          />
          {errors.blood_group && (
            <Text style={styles.error}>{errors.blood_group}</Text>
          )}
        </View>

        <View style={styles.unitsRow}>
          <View style={styles.flex}>
            <Text style={styles.label}>
              Units needed<Text style={styles.req}>*</Text>
            </Text>
            <Text style={styles.hint}>1 to {MAX_UNITS} units.</Text>
          </View>
          <View style={styles.stepper}>
            <PressableArea
              onPress={() =>
                set("units_required", Math.max(1, form.units_required - 1))
              }
              disabled={form.units_required <= 1}
              style={styles.stepBtn}
              accessibilityRole="button"
              accessibilityLabel="Fewer units"
            >
              <Minus size={18} color={colors.foreground} />
            </PressableArea>
            <Text style={styles.units}>{form.units_required}</Text>
            <PressableArea
              onPress={() =>
                set(
                  "units_required",
                  Math.min(MAX_UNITS, form.units_required + 1)
                )
              }
              disabled={form.units_required >= MAX_UNITS}
              style={styles.stepBtn}
              accessibilityRole="button"
              accessibilityLabel="More units"
            >
              <Plus size={18} color={colors.foreground} />
            </PressableArea>
          </View>
        </View>
        {errors.units_required && (
          <Text style={styles.error}>{errors.units_required}</Text>
        )}
      </Card>

      <Card>
        <Input
          label="Hospital name"
          required
          value={form.hospital_name}
          onChangeText={(t) => set("hospital_name", t)}
          placeholder="e.g. Government Medical College & Hospital"
          error={errors.hospital_name}
        />
        <Input
          label="Hospital address"
          required
          value={form.hospital_address}
          onChangeText={(t) => set("hospital_address", t)}
          placeholder="e.g. Ward 4, Civil Lines, Yavatmal"
          multiline
          error={errors.hospital_address}
        />
      </Card>

      <Card>
        <Input
          label="Your name"
          required
          value={form.requester_name}
          onChangeText={(t) => set("requester_name", t)}
          placeholder="e.g. Ananya Verma"
          autoComplete="name"
          error={errors.requester_name}
        />
        <Input
          label="Your mobile number"
          required
          prefix="+91"
          mono
          value={form.requester_phone}
          onChangeText={(t) =>
            set("requester_phone", t.replace(/\D/g, "").slice(0, 10))
          }
          placeholder="99001 44556"
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={10}
          error={errors.requester_phone}
        />
      </Card>

      <Card>
        <View style={styles.group}>
          <Text style={styles.label}>
            How urgent is it?<Text style={styles.req}>*</Text>
          </Text>
          <ChipGroup
            options={URGENCIES}
            labels={URGENCY_TEXT}
            columns={3}
            value={form.urgency}
            onChange={(u) => set("urgency", u)}
            error={!!errors.urgency}
            accessibilityLabel="Urgency"
          />
          {form.urgency && (
            <Text style={styles.hint}>{URGENCY_HINT[form.urgency]}</Text>
          )}
          {errors.urgency && <Text style={styles.error}>{errors.urgency}</Text>}
        </View>
      </Card>

      <Text style={styles.hint}>
        We contact registered donors near the hospital. Donor details are
        shared only with their consent.
      </Text>
      <Checkbox
        checked={form.consent}
        onChange={(c) => set("consent", c)}
        error={errors.consent}
        label="I confirm this is a genuine medical blood requirement and agree that Dhairya Foundation may coordinate with hospitals and donors on my behalf."
      />

      {errors._root && (
        <Text style={styles.error} accessibilityRole="alert">
          {errors._root}
        </Text>
      )}
      <Button label="Send Blood Request" onPress={submit} loading={loading} />
      <Text style={[styles.hint, styles.center]}>
        Helpline 24/7: {NGO_HELPLINE}
      </Text>
    </ScreenContainer>
  )
}

/** Requests already sent, so their status can be opened again later. */
function MyRequests() {
  const styles = useStyles()
  const { colors } = useTheme()
  const userId = useAuth().session?.user.id ?? null
  const { data, error, reload } = useLoad(userId, () =>
    getMyBloodRequests(userId!)
  )
  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload])
  )

  if (error && !data) {
    return (
      <Card>
        <Text style={styles.hint}>
          Couldn&apos;t load your earlier requests. {error.message}
        </Text>
        <Button label="Try Again" variant="secondary" onPress={reload} />
      </Card>
    )
  }
  if (!data?.length) return null
  return (
    <Card>
      <Text style={styles.label}>Your requests</Text>
      {data.map((r) => (
        <PressableArea
          key={r.id}
          onPress={() =>
            router.push({ pathname: "/blood-request/[id]", params: { id: r.id } })
          }
          style={styles.request}
          accessibilityRole="button"
          accessibilityLabel={`Request for ${r.patientName}, ${BLOOD_STATUS_LABELS[r.status]}`}
        >
          <View style={styles.flex}>
            <Text style={styles.label}>
              {r.bloodGroup} · {r.patientName}
            </Text>
            <Text style={styles.hint}>{r.hospitalName}</Text>
          </View>
          <Badge
            tone={BLOOD_STATUS_TONES[r.status]}
            label={BLOOD_STATUS_LABELS[r.status]}
          />
          <ChevronRight size={18} color={colors.mutedForeground} />
        </PressableArea>
      ))}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  request: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flex: { flex: 1 },
  group: { gap: 8 },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  req: { color: colors.primary },
  hint: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  center: { textAlign: "center" },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
  unitsRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  units: {
    fontFamily: fonts.mono,
    fontSize: 18,
    minWidth: 24,
    textAlign: "center",
    color: colors.foreground,
  },
  done: { alignItems: "center", gap: 12, paddingTop: 32 },
  doneTitle: {
    fontFamily: fonts.title,
    fontSize: 26,
    color: colors.foreground,
  },
  doneText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
    textAlign: "center",
  },
}))
