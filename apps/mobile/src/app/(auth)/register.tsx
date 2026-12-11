import { router, useLocalSearchParams } from "expo-router"
import { Info } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import {
  Button,
  Card,
  Checkbox,
  ChipGroup,
  Input,
  PasswordInput,
} from "@/components/ui"
import { JoinAsPicker } from "@/features/auth/join-as-picker"
import {
  AMBULANCE_TYPE_LABELS,
  AMBULANCE_TYPES,
  BLOOD_GROUPS,
  compact,
  DEFAULT_CITY,
  type RegisterErrors,
  type RegisterValues,
  validateRegister,
} from "@/features/auth/register-form"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export default function RegisterScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ role?: string }>()
  const [values, setValues] = useState<RegisterValues>({
    role: params.role === "rider" ? "rider" : "user",
    fullName: "",
    phone: "",
    email: "",
    password: "",
    city: DEFAULT_CITY,
    area: "",
    vehicleNumber: "",
    licenceNumber: "",
    terms: false,
  })
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [loading, setLoading] = useState(false)
  const isDriver = values.role === "rider"

  const set = <K extends keyof RegisterValues>(
    key: K,
    value: RegisterValues[K]
  ) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const submit = () => {
    const next = validateRegister(values)
    setErrors(next)
    if (Object.keys(next).length) {
      Alert.alert(
        "Check the form",
        "Some required fields are missing or invalid."
      )
      return
    }
    setLoading(true)
    // Mock: no backend in the UI phase. Verify the number next.
    setTimeout(() => {
      setLoading(false)
      router.push({
        pathname: "/otp",
        params: { phone: values.phone, role: values.role },
      })
    }, 700)
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title="Create Account"
          subtitle="Register as a User or Ambulance Driver"
        />
      }
      footer={
        <Button
          label={isDriver ? "Create Driver Account" : "Create User Account"}
          onPress={submit}
          loading={loading}
        />
      }
    >
      <Card>
        <JoinAsPicker value={values.role} onChange={(r) => set("role", r)} />
      </Card>

      <Card>
        <Input
          label="Full Name"
          required
          value={values.fullName}
          onChangeText={(t) => set("fullName", t)}
          placeholder="Enter your full name"
          autoComplete="name"
          textContentType="name"
          error={errors.fullName}
        />
        <Input
          label="Mobile Number (OTP)"
          required
          prefix="+91"
          mono
          value={values.phone}
          onChangeText={(t) => set("phone", t.replace(/\D/g, "").slice(0, 10))}
          placeholder="98XXXXXXXX"
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={10}
          error={errors.phone}
        />
        <View style={styles.group}>
          <Input
            label="Email & Password"
            required
            value={values.email}
            onChangeText={(t) => set("email", t)}
            placeholder="name@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            error={errors.email}
          />
          <PasswordInput
            value={values.password}
            onChangeText={(t) => set("password", t)}
            placeholder="Create password (min 8 characters)"
            autoComplete="new-password"
            textContentType="newPassword"
            error={errors.password}
          />
        </View>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Input
              label="City"
              required
              value={values.city}
              onChangeText={(t) => set("city", t)}
              placeholder="City"
              autoComplete="postal-address-locality"
              error={errors.city}
            />
          </View>
          <View style={styles.flex}>
            <Input
              label="Area / Locality"
              required
              value={values.area}
              onChangeText={(t) => set("area", t)}
              placeholder="e.g. Tilak Nagar"
              error={errors.area}
            />
          </View>
        </View>

        {!isDriver && (
          <View style={styles.group}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>
                Blood Group<Text style={styles.req}>*</Text>
              </Text>
              <Text style={styles.hint}>For nearby SMS alerts</Text>
            </View>
            <ChipGroup
              options={BLOOD_GROUPS}
              value={values.bloodGroup}
              onChange={(g) => set("bloodGroup", g)}
              error={!!errors.bloodGroup}
              accessibilityLabel="Blood group"
            />
            {errors.bloodGroup && (
              <Text style={styles.error}>{errors.bloodGroup}</Text>
            )}
          </View>
        )}
      </Card>

      {isDriver && (
        <Card>
          <Text style={styles.sectionTitle}>Ambulance & Licence</Text>
          <Input
            label="Vehicle Number"
            required
            mono
            value={values.vehicleNumber}
            onChangeText={(t) => set("vehicleNumber", t.toUpperCase())}
            onBlur={() =>
              values.vehicleNumber &&
              set("vehicleNumber", compact(values.vehicleNumber))
            }
            placeholder="MH29AB1234"
            autoCapitalize="characters"
            maxLength={13}
            error={errors.vehicleNumber}
          />
          <View style={styles.group}>
            <Text style={styles.label}>
              Ambulance Type<Text style={styles.req}>*</Text>
            </Text>
            <ChipGroup
              options={AMBULANCE_TYPES}
              labels={AMBULANCE_TYPE_LABELS}
              columns={1}
              value={values.vehicleType}
              onChange={(t) => set("vehicleType", t)}
              error={!!errors.vehicleType}
              accessibilityLabel="Ambulance type"
            />
            {errors.vehicleType && (
              <Text style={styles.error}>{errors.vehicleType}</Text>
            )}
          </View>
          <Input
            label="Driving Licence Number"
            required
            mono
            value={values.licenceNumber}
            onChangeText={(t) => set("licenceNumber", t.toUpperCase())}
            placeholder="MH2920110012345"
            autoCapitalize="characters"
            maxLength={18}
            error={errors.licenceNumber}
          />
          <View style={styles.note}>
            <Info size={16} color={colors.primary} />
            <Text style={styles.noteText}>
              After sign-up, upload your licence, RC, insurance and ambulance
              permit. Our team verifies them before you can accept trips.
            </Text>
          </View>
        </Card>
      )}

      <Checkbox
        checked={values.terms}
        onChange={(c) => set("terms", c)}
        error={errors.terms}
        label={
          isDriver
            ? "I agree to the Terms of Service and Privacy Policy, and confirm my documents are genuine."
            : "I agree to the Terms of Service and Privacy Policy, and to receive SMS alerts for nearby blood requests."
        }
      />
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  group: { gap: 8 },
  row: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  req: { color: colors.primary },
  hint: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  sectionTitle: {
    fontFamily: fonts.titleSemi,
    fontSize: 16,
    color: colors.foreground,
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
  note: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.blush,
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
  },
}))
