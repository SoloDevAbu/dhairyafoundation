import { emailLoginSchema, otpRequestSchema } from "@workspace/shared/schemas"
import { Link, router } from "expo-router"
import { Eye, EyeOff } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { AppHeader, ScreenContainer } from "@/components/common"
import {
  Badge,
  Button,
  Card,
  Input,
  PressableArea,
  SegmentedControl,
} from "@/components/ui"
import { type Role, RolePicker } from "@/features/auth/role-picker"
import { skipToEmergency } from "@/features/auth/skip-to-emergency"
import { TrustRow } from "@/features/auth/trust-row"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

type Method = "otp" | "email"

export default function LoginScreen() {
  const styles = useStyles()
  const [role, setRole] = useState<Role>("user")
  const [method, setMethod] = useState<Method>("otp")

  return (
    <ScreenContainer>
      <AppHeader />

      <View style={styles.main}>
        <View style={styles.hero}>
          <Badge label="Avg Arrival: 6–8 mins" />
          <Text style={styles.title} accessibilityRole="header">
            Emergency Ambulance at Your Doorstep
          </Text>
          <Text style={styles.subtitle}>
            Book ICU, Oxygen, or Basic ambulances with live GPS tracking and
            zero hidden fees.
          </Text>
        </View>

        <View>
          <Card>
            <RolePicker value={role} onChange={setRole} />
            <SegmentedControl
              value={method}
              onChange={setMethod}
              options={[
                { value: "otp", label: "Mobile OTP" },
                { value: "email", label: "Email & Password" },
              ]}
            />

            {method === "otp" ? (
              <OtpForm key="otp" role={role} />
            ) : (
              <EmailForm key="email" role={role} />
            )}

            <Button
              label="Skip & Book Emergency Now"
              variant="outline"
              onPress={skipToEmergency}
            />

            <View style={styles.footer}>
              <Text style={styles.footerText}>New here? </Text>
              <Link href={{ pathname: "/register", params: { role } }} asChild>
                <PressableArea hitSlop={12} accessibilityRole="link">
                  <Text style={styles.link}>
                    Create account as User or Driver
                  </Text>
                </PressableArea>
              </Link>
            </View>
          </Card>
        </View>
      </View>

      <TrustRow />
    </ScreenContainer>
  )
}

function OtpForm({ role }: { role: Role }) {
  const styles = useStyles()
  const [phone, setPhone] = useState("")
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(false)

  const submit = () => {
    const parsed = otpRequestSchema.safeParse({ phone })
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Enter a valid mobile number."
      )
      return
    }
    setError(undefined)
    setLoading(true)
    // Mock request: no backend in the UI phase.
    setTimeout(() => {
      setLoading(false)
      router.push({
        pathname: "/otp",
        params: { phone: parsed.data.phone, role },
      })
    }, 700)
  }

  return (
    <View style={styles.form}>
      <Input
        label="Enter Mobile Number"
        required
        prefix="+91"
        mono
        value={phone}
        onChangeText={(t) => {
          setPhone(t.replace(/\D/g, "").slice(0, 10))
          if (error) setError(undefined)
        }}
        placeholder="98XXXXXXXX"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        maxLength={10}
        returnKeyType="done"
        onSubmitEditing={submit}
        error={error}
      />
      <Button label="Continue with OTP" onPress={submit} loading={loading} />
    </View>
  )
}

function EmailForm({ role }: { role: Role }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {}
  )
  const [loading, setLoading] = useState(false)

  const submit = () => {
    const parsed = emailLoginSchema.safeParse({ email: email.trim(), password })
    if (!parsed.success) {
      const next: typeof errors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof errors
        next[key] ??= issue.message
      }
      setErrors(next)
      return
    }
    setErrors({})
    setLoading(true)
    setTimeout(() => {
      setLoading(false)
      router.push({ pathname: "/location", params: { role } })
    }, 700)
  }

  return (
    <View style={styles.form}>
      <Input
        label="Email"
        required
        value={email}
        onChangeText={(t) => {
          setEmail(t)
          if (errors.email) setErrors((e) => ({ ...e, email: undefined }))
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        error={errors.email}
      />
      <Input
        label="Password"
        required
        value={password}
        onChangeText={(t) => {
          setPassword(t)
          if (errors.password) setErrors((e) => ({ ...e, password: undefined }))
        }}
        placeholder="At least 8 characters"
        secureTextEntry={!show}
        autoCapitalize="none"
        autoComplete="password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={submit}
        error={errors.password}
        right={
          <PressableArea
            onPress={() => setShow((s) => !s)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={show ? "Hide password" : "Show password"}
          >
            {show ? (
              <EyeOff size={20} color={colors.mutedForeground} />
            ) : (
              <Eye size={20} color={colors.mutedForeground} />
            )}
          </PressableArea>
        }
      />
      <PressableArea
        style={styles.forgot}
        hitSlop={8}
        accessibilityRole="button"
        onPress={() =>
          Alert.alert(
            "Reset password",
            "A reset link will be sent to your email (coming soon)."
          )
        }
      >
        <Text style={styles.link}>Forgot password?</Text>
      </PressableArea>
      <Button label="Login" onPress={submit} loading={loading} />
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  main: { flex: 1, justifyContent: "center", gap: 16 },
  hero: { gap: 10 },
  title: {
    fontFamily: fonts.title,
    fontSize: 28,
    lineHeight: 34,
    color: colors.foreground,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
  },
  form: { gap: 12 },
  forgot: { alignSelf: "flex-end" },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
  },
  footerText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.mutedForeground,
  },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.primary,
    textDecorationLine: "underline",
  },
}))
