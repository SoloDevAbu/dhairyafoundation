import {
  BLOOD_GROUPS,
  type BloodGroup,
  MAX_UNITS_PER_REQUEST,
  URGENCY_LABELS,
  URGENCY_LEVELS,
} from "@workspace/shared/constants"
import { bloodRequestSchema } from "@workspace/shared/schemas"
import { router } from "expo-router"
import { CheckCircle2, Minus, Phone, Plus } from "lucide-react-native"
import { useState } from "react"
import { Alert, Linking, Text, View } from "react-native"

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
import { DEFAULT_CITY } from "@/features/auth/register-form"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Urgency = (typeof URGENCY_LEVELS)[number]

type Form = {
  patientName: string
  bloodGroup?: BloodGroup
  units: number
  hospital: string
  city: string
  area: string
  contactPerson: string
  phone: string
  urgency?: Urgency
  consent: boolean
}

type Errors = Partial<Record<keyof Form, string>>

/** Mock hospital shortcuts in Yavatmal. */
const HOSPITALS = [
  "VNMC Government Medical College & Hospital",
  "Criticare Hospital",
  "District Women Hospital",
]

const initial: Form = {
  patientName: "",
  units: 1,
  hospital: "",
  city: DEFAULT_CITY,
  area: "",
  contactPerson: "",
  phone: "",
  consent: false,
}

type Sent = { id: string; donors: number; group: BloodGroup; units: number }

/** Blood tab: request blood; nearby matching donors get an SMS (mock). */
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

  const submit = () => {
    const parsed = bloodRequestSchema.safeParse(form)
    if (!parsed.success) {
      const next: Errors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof Form
        next[key] ??= issue.message
      }
      setErrors(next)
      Alert.alert(
        "Check the form",
        "Some required fields are missing or invalid."
      )
      return
    }
    setLoading(true)
    setTimeout(() => {
      setLoading(false)
      setSent({
        id: `REQ-${Math.floor(9000 + Math.random() * 999)}`,
        donors: 6 + Math.floor(Math.random() * 10),
        group: parsed.data.bloodGroup,
        units: parsed.data.units,
      })
    }, 900)
  }

  if (sent) {
    return (
      <ScreenContainer inTabs>
        <View style={styles.done}>
          <CheckCircle2 size={56} color={colors.success} />
          <Text style={styles.doneTitle}>Request sent</Text>
          <Badge label={sent.id} />
          <Text style={styles.doneText}>
            We sent an SMS to {sent.donors} verified {sent.group} donors near{" "}
            {form.area || form.city}. Donors who can help will call{" "}
            {form.contactPerson} on +91 {form.phone}.
          </Text>
          <Text style={styles.doneText}>
            Keep your Request ID to track it. Our team also follows up on every
            request.
          </Text>
        </View>
        <Button
          label="Track Donor Responses"
          onPress={() =>
            router.push({
              pathname: "/blood-request/[id]",
              params: {
                id: sent.id,
                patient: form.patientName,
                group: sent.group,
                units: String(sent.units),
                hospital: form.hospital,
                donors: String(sent.donors),
              },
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
          }}
        />
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer inTabs>
      <TabHeader
        title="Need Blood Urgently?"
        subtitle={`Submit a request and we SMS nearby donors in ${DEFAULT_CITY}.`}
      />

      <Card>
        <Input
          label="Patient Name"
          required
          value={form.patientName}
          onChangeText={(t) => set("patientName", t)}
          placeholder="Full name of the patient"
          error={errors.patientName}
        />

        <View style={styles.group}>
          <Text style={styles.label}>
            Blood Group Needed<Text style={styles.req}>*</Text>
          </Text>
          <ChipGroup
            options={BLOOD_GROUPS}
            value={form.bloodGroup}
            onChange={(g) => set("bloodGroup", g)}
            error={!!errors.bloodGroup}
            accessibilityLabel="Blood group needed"
          />
          {errors.bloodGroup && (
            <Text style={styles.error}>{errors.bloodGroup}</Text>
          )}
        </View>

        <View style={styles.unitsRow}>
          <View style={styles.flex}>
            <Text style={styles.label}>
              Units<Text style={styles.req}>*</Text>
            </Text>
            <Text style={styles.hint}>
              Up to {MAX_UNITS_PER_REQUEST}; more → call helpline
            </Text>
          </View>
          <View style={styles.stepper}>
            <PressableArea
              onPress={() => set("units", Math.max(1, form.units - 1))}
              disabled={form.units <= 1}
              style={styles.stepBtn}
              accessibilityRole="button"
              accessibilityLabel="Fewer units"
            >
              <Minus size={18} color={colors.foreground} />
            </PressableArea>
            <Text style={styles.units}>{form.units}</Text>
            <PressableArea
              onPress={() =>
                set("units", Math.min(MAX_UNITS_PER_REQUEST, form.units + 1))
              }
              disabled={form.units >= MAX_UNITS_PER_REQUEST}
              style={styles.stepBtn}
              accessibilityRole="button"
              accessibilityLabel="More units"
            >
              <Plus size={18} color={colors.foreground} />
            </PressableArea>
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>
            Urgency<Text style={styles.req}>*</Text>
          </Text>
          <ChipGroup
            options={URGENCY_LEVELS}
            labels={URGENCY_LABELS}
            columns={3}
            value={form.urgency}
            onChange={(u) => set("urgency", u)}
            error={!!errors.urgency}
            accessibilityLabel="Urgency"
          />
          {errors.urgency && <Text style={styles.error}>{errors.urgency}</Text>}
        </View>
      </Card>

      <Card>
        <View style={styles.group}>
          <Input
            label="Hospital"
            required
            value={form.hospital}
            onChangeText={(t) => set("hospital", t)}
            placeholder="Where is the patient admitted?"
            error={errors.hospital}
          />
          <View style={styles.chips}>
            {HOSPITALS.map((h) => (
              <PressableArea
                key={h}
                onPress={() => set("hospital", h)}
                style={styles.chip}
              >
                <Text style={styles.chipText} numberOfLines={1}>
                  {h.split(" ").slice(0, 2).join(" ")}
                </Text>
              </PressableArea>
            ))}
          </View>
        </View>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Input
              label="City"
              required
              value={form.city}
              onChangeText={(t) => set("city", t)}
              error={errors.city}
            />
          </View>
          <View style={styles.flex}>
            <Input
              label="Area"
              required
              value={form.area}
              onChangeText={(t) => set("area", t)}
              placeholder="e.g. Civil Lines"
              error={errors.area}
            />
          </View>
        </View>
        <Input
          label="Contact Person"
          required
          value={form.contactPerson}
          onChangeText={(t) => set("contactPerson", t)}
          placeholder="Who should donors call?"
          error={errors.contactPerson}
        />
        <Input
          label="Contact Mobile"
          required
          prefix="+91"
          mono
          value={form.phone}
          onChangeText={(t) => set("phone", t.replace(/\D/g, "").slice(0, 10))}
          placeholder="98XXXXXXXX"
          keyboardType="phone-pad"
          maxLength={10}
          error={errors.phone}
        />
      </Card>

      <Checkbox
        checked={form.consent}
        onChange={(c) => set("consent", c)}
        error={errors.consent}
        label="I confirm this is a genuine medical requirement."
      />

      <Button label="Send Blood Request" onPress={submit} loading={loading} />
      <Text style={[styles.hint, styles.center]}>
        Helpline 24/7: {NGO_HELPLINE}
      </Text>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 10 },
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
  },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 12, color: colors.primary },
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
