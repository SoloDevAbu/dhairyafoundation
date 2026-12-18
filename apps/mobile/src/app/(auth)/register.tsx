import { router, useLocalSearchParams } from "expo-router"
import { Info } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import {
  Button,
  Card,
  Checkbox,
  Input,
  PasswordInput,
} from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { homeRouteFor } from "@/features/auth/home-route"
import { JoinAsPicker } from "@/features/auth/join-as-picker"
import {
  type RegisterErrors,
  type RegisterValues,
  validateRegister,
} from "@/features/auth/register-form"
import { useRiderVerification } from "@/features/rider/verification-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { signUpWithEmail } from "@/services/auth"

export default function RegisterScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ role?: string }>()
  const { refresh } = useAuth()
  const { startApplication } = useRiderVerification()
  const [values, setValues] = useState<RegisterValues>({
    role: params.role === "rider" ? "rider" : "user",
    fullName: "",
    email: "",
    password: "",
    terms: false,
  })
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [formError, setFormError] = useState<string>()
  const [loading, setLoading] = useState(false)
  const isDriver = values.role === "rider"

  const set = <K extends keyof RegisterValues>(
    key: K,
    value: RegisterValues[K]
  ) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const submit = async () => {
    const next = validateRegister(values)
    setErrors(next)
    setFormError(undefined)
    if (Object.keys(next).length) {
      Alert.alert(
        "Check the form",
        "Some required fields are missing or invalid."
      )
      return
    }
    setLoading(true)
    const result = await signUpWithEmail({
      fullName: values.fullName.trim(),
      email: values.email.trim(),
      password: values.password,
    })
    if (!result.ok) {
      setLoading(false)
      setFormError(result.error)
      return
    }
    if (result.needsEmailConfirmation) {
      setLoading(false)
      Alert.alert(
        "Confirm your email",
        `We sent a link to ${values.email.trim()}. Open it to confirm your account, then sign in here.`,
        [
          {
            text: "Go to Sign In",
            onPress: () =>
              router.replace({
                pathname: "/login",
                params: { role: values.role },
              }),
          },
        ]
      )
      return
    }
    const route = homeRouteFor(await refresh(), values.role)
    setLoading(false)
    if (route === "/rider-documents") startApplication()
    router.replace(route)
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
        <View style={styles.note}>
          <Info size={16} color={colors.primary} />
          <Text style={styles.noteText}>
            {isDriver
              ? "After sign-up you'll add your ambulance details and upload your licence, RC, insurance and permit. Our team verifies them before you can accept trips."
              : "Use the same email and password on our website. To register as a blood donor, visit our website."}
          </Text>
        </View>
      </Card>

      <Checkbox
        checked={values.terms}
        onChange={(c) => set("terms", c)}
        error={errors.terms}
        label={
          isDriver
            ? "I agree to the Terms of Service and Privacy Policy, and confirm my documents are genuine."
            : "I agree to the Terms of Service and Privacy Policy."
        }
      />

      {formError && (
        <Text style={styles.error} accessibilityRole="alert">
          {formError}
        </Text>
      )}
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  group: { gap: 8 },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 19,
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
