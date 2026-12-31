import {
  EMAIL_CODE_RESEND_SECONDS,
  OTP_LENGTH,
  passwordResetRequestSchema,
  passwordResetSchema,
} from "@workspace/shared/schemas"
import { router, useLocalSearchParams } from "expo-router"
import { useEffect, useState } from "react"
import { Text, View } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import {
  Button,
  Card,
  Input,
  PasswordInput,
  PressableArea,
} from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { homeRouteFor } from "@/features/auth/home-route"
import { saveRole } from "@/features/auth/saved-role"
import { fonts } from "@/lib/theme"
import { makeStyles } from "@/lib/theme-provider"
import { requestPasswordReset, resetPassword } from "@/services/auth"

type Errors = Partial<
  Record<"email" | "otp" | "password" | "confirmPassword", string>
>

function firstErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Errors = {}
  for (const issue of issues) {
    const key = String(issue.path[0]) as keyof Errors
    errors[key] ??= issue.message
  }
  return errors
}

/** Email → 6-digit code + new password. Signs the user in when it is done. */
export default function ForgotPasswordScreen() {
  const styles = useStyles()
  const { role } = useLocalSearchParams<{ role?: string }>()
  const { refresh } = useAuth()
  const [email, setEmail] = useState("")
  const [sentTo, setSentTo] = useState<string>()
  const [otp, setOtp] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [codeAccepted, setCodeAccepted] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string>()
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (seconds <= 0) return
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [seconds])

  const clearError = (key: keyof Errors) => {
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const sendCode = async () => {
    if (loading || seconds > 0) return
    setFormError(undefined)
    const parsed = passwordResetRequestSchema.safeParse({ email })
    if (!parsed.success) {
      setErrors(firstErrors(parsed.error.issues))
      return
    }
    setErrors({})
    setLoading(true)
    const result = await requestPasswordReset(parsed.data.email)
    setLoading(false)
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    setSentTo(parsed.data.email)
    setOtp("")
    setSeconds(EMAIL_CODE_RESEND_SECONDS)
  }

  const savePassword = async () => {
    if (loading || !sentTo) return
    setFormError(undefined)
    const parsed = passwordResetSchema.safeParse({
      otp,
      password,
      confirmPassword,
    })
    if (!parsed.success) {
      setErrors(firstErrors(parsed.error.issues))
      return
    }
    setErrors({})
    setLoading(true)
    const result = await resetPassword({
      email: sentTo,
      otp: parsed.data.otp,
      password: parsed.data.password,
      codeAccepted,
    })
    if (!result.ok) {
      setLoading(false)
      setCodeAccepted(result.codeAccepted ?? false)
      setFormError(result.error)
      return
    }
    const chosen = role === "rider" ? "rider" : "user"
    await saveRole(chosen)
    const route = homeRouteFor(await refresh(), chosen)
    setLoading(false)
    if (router.canDismiss()) router.dismissAll()
    router.replace(route)
  }

  const changeEmail = () => {
    setSentTo(undefined)
    // The email limit is per account, so a corrected email need not wait.
    setSeconds(0)
    setOtp("")
    setCodeAccepted(false)
    setErrors({})
    setFormError(undefined)
  }

  return (
    <ScreenContainer
      header={
        <ScreenHeader
          title={sentTo ? "Choose a New Password" : "Forgot Password"}
          subtitle={
            sentTo
              ? "Enter the code from your email"
              : `We'll email you a ${OTP_LENGTH}-digit code`
          }
        />
      }
      footer={
        <Button
          label={sentTo ? "Save Password & Sign In" : "Send Code"}
          onPress={sentTo ? savePassword : sendCode}
          loading={loading}
        />
      }
    >
      <Card>
        {sentTo ? (
          <View style={styles.form}>
            <Text style={styles.note}>
              If <Text style={styles.strong}>{sentTo}</Text> has an account, we
              sent it a code. Check your spam folder too.
            </Text>
            <PressableArea
              onPress={changeEmail}
              disabled={loading}
              hitSlop={12}
              accessibilityRole="button"
              style={styles.start}
            >
              <Text style={styles.link}>Use a different email</Text>
            </PressableArea>

            {/* Once the code is accepted it is used up: hide it on a retry. */}
            {!codeAccepted && (
              <>
                <Input
                  label={`${OTP_LENGTH}-Digit Code`}
                  required
                  mono
                  value={otp}
                  onChangeText={(t) => {
                    setOtp(t.replace(/\D/g, "").slice(0, OTP_LENGTH))
                    clearError("otp")
                  }}
                  placeholder="123456"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  error={errors.otp}
                />
                {seconds > 0 ? (
                  <Text style={styles.note}>Resend code in {seconds}s</Text>
                ) : (
                  <PressableArea
                    onPress={sendCode}
                    disabled={loading}
                    hitSlop={12}
                    accessibilityRole="button"
                    style={styles.start}
                  >
                    <Text style={styles.link}>Resend code</Text>
                  </PressableArea>
                )}
              </>
            )}

            <PasswordInput
              label="New Password"
              required
              value={password}
              onChangeText={(t) => {
                setPassword(t)
                clearError("password")
              }}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              textContentType="newPassword"
              error={errors.password}
            />
            <PasswordInput
              label="Confirm New Password"
              required
              value={confirmPassword}
              onChangeText={(t) => {
                setConfirmPassword(t)
                clearError("confirmPassword")
              }}
              placeholder="Enter it again"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={savePassword}
              error={errors.confirmPassword}
            />
          </View>
        ) : (
          <Input
            label="Email"
            required
            value={email}
            onChangeText={(t) => {
              setEmail(t)
              clearError("email")
            }}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={sendCode}
            error={errors.email}
          />
        )}
      </Card>

      {formError && (
        <Text style={styles.error} accessibilityRole="alert">
          {formError}
        </Text>
      )}
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  form: { gap: 12 },
  start: { alignSelf: "flex-start" },
  note: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  strong: { fontFamily: fonts.bodySemi, color: colors.foreground },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.primary,
    textDecorationLine: "underline",
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.destructive,
  },
}))
