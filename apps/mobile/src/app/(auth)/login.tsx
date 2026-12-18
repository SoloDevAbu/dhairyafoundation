import { emailLoginSchema } from "@workspace/shared/schemas"
import { Link, router, useLocalSearchParams } from "expo-router"
import { Eye, EyeOff, Smartphone } from "lucide-react-native"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { AppHeader, ScreenContainer } from "@/components/common"
import { Button, Card, Input, PressableArea } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { homeRouteFor } from "@/features/auth/home-route"
import { type Role, RolePicker } from "@/features/auth/role-picker"
import { useRiderVerification } from "@/features/rider/verification-context"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { signInWithEmail } from "@/services/auth"

export default function LoginScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const params = useLocalSearchParams<{ role?: string }>()
  const [role, setRole] = useState<Role>(
    params.role === "rider" ? "rider" : "user"
  )

  return (
    <ScreenContainer>
      <AppHeader />

      <View style={styles.main}>
        <View style={styles.hero}>
          <Text style={styles.title} accessibilityRole="header">
            Welcome back
          </Text>
          <Text style={styles.subtitle}>
            Book an ambulance: compare verified drivers, pick a time, pay after
            the trip.
          </Text>
        </View>

        <View>
          <Card>
            <RolePicker value={role} onChange={setRole} />
            <EmailForm role={role} />

            <View style={styles.divider}>
              <View style={styles.line} />
              <Text style={styles.or}>or</Text>
              <View style={styles.line} />
            </View>

            <Button
              label="Continue with Phone Number"
              variant="outline"
              icon={<Smartphone size={18} color={colors.primary} />}
              onPress={() =>
                router.push({ pathname: "/phone", params: { role } })
              }
            />

            <View style={styles.footer}>
              <Text style={styles.footerText}>New here? </Text>
              <Link href={{ pathname: "/register", params: { role } }} asChild>
                <PressableArea hitSlop={12} accessibilityRole="link">
                  <Text style={styles.link}>Create account</Text>
                </PressableArea>
              </Link>
            </View>
          </Card>
        </View>
      </View>
    </ScreenContainer>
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
  const [formError, setFormError] = useState<string>()
  const { refresh } = useAuth()
  const { startApplication } = useRiderVerification()

  const submit = async () => {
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
    setFormError(undefined)
    setLoading(true)
    const result = await signInWithEmail(
      parsed.data.email,
      parsed.data.password
    )
    if (!result.ok) {
      setLoading(false)
      setFormError(result.error)
      return
    }
    const route = homeRouteFor(await refresh(), role)
    setLoading(false)
    // A new driver starts the document upload for admin approval.
    if (route === "/rider-documents") startApplication()
    router.replace(route)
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
      {formError && (
        <Text style={styles.formError} accessibilityRole="alert">
          {formError}
        </Text>
      )}
      <Button label="Login" onPress={submit} loading={loading} />
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  main: { flex: 1, justifyContent: "center", gap: 16 },
  title: {
    fontFamily: fonts.title,
    fontSize: 28,
    lineHeight: 34,
    color: colors.foreground,
  },
  hero: { gap: 6 },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
  },
  divider: { flexDirection: "row", alignItems: "center", gap: 12 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { fontFamily: fonts.body, fontSize: 13, color: colors.mutedForeground },
  form: { gap: 12 },
  forgot: { alignSelf: "flex-end" },
  formError: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.destructive,
  },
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
