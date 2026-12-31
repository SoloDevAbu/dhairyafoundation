import { otpRequestSchema } from "@workspace/shared/schemas"
import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft } from "lucide-react-native"
import { useState } from "react"
import { Text, TextInput, View } from "react-native"

import { ScreenContainer } from "@/components/common"
import { Button, PressableArea } from "@/components/ui"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { PHONE_OTP_ENABLED, requestPhoneOtp } from "@/services/auth"

const PHONE_LENGTH = 10

/** Sign in with a mobile number: enter it here, then the code on /otp. */
export default function PhoneScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { role = "user" } = useLocalSearchParams<{ role?: string }>()
  const [phone, setPhone] = useState("")
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(false)

  const ready = phone.length === PHONE_LENGTH
  const borderColor = error
    ? colors.destructive
    : focused
      ? colors.primary
      : colors.border

  const submit = async () => {
    const parsed = otpRequestSchema.safeParse({ phone })
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Enter a valid mobile number."
      )
      return
    }
    if (!PHONE_OTP_ENABLED) {
      setError("SMS login is not switched on yet. Please use email for now.")
      return
    }
    setError(undefined)
    setLoading(true)
    const result = await requestPhoneOtp(parsed.data.phone)
    setLoading(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    router.push({
      pathname: "/otp",
      params: { phone: parsed.data.phone, role },
    })
  }

  return (
    <ScreenContainer
      footer={
        <Button
          label="Continue"
          onPress={submit}
          loading={loading}
          disabled={!ready}
        />
      }
    >
      <View>
        <PressableArea
          onPress={() => router.back()}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={22} color={colors.foreground} />
        </PressableArea>
      </View>

      <View style={styles.hero}>
        <Text style={styles.title} accessibilityRole="header">
          What&apos;s your number?
        </Text>
        <Text style={styles.subtitle}>
          We&apos;ll text you a code to confirm it&apos;s you.
        </Text>
      </View>

      <View style={styles.fieldWrap}>
        <View style={styles.row}>
          <View
            style={[styles.country, { borderColor }]}
            accessible
            accessibilityLabel="India"
          >
            <Text style={styles.flag}>🇮🇳</Text>
          </View>
          <View style={[styles.field, { borderColor }]}>
            <Text style={styles.code}>+91</Text>
            <TextInput
              value={phone}
              onChangeText={(t) => {
                setPhone(t.replace(/\D/g, "").slice(0, PHONE_LENGTH))
                if (error) setError(undefined)
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onSubmitEditing={submit}
              placeholder="98XXXXXXXX"
              placeholderTextColor={colors.placeholder}
              cursorColor={colors.primary}
              selectionColor={colors.border}
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              maxLength={PHONE_LENGTH}
              returnKeyType="done"
              autoFocus
              accessibilityLabel="Mobile number"
              style={styles.input}
            />
          </View>
        </View>
        {error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </View>
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  back: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.secondary,
  },
  hero: { gap: 8, marginTop: 24 },
  title: {
    fontFamily: fonts.title,
    fontSize: 28,
    lineHeight: 34,
    color: colors.foreground,
    textTransform: "uppercase",
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
  },
  fieldWrap: { gap: 8, marginTop: 24 },
  row: { flexDirection: "row", gap: 12 },
  country: {
    width: 72,
    minHeight: 56,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
  },
  flag: { fontSize: 24 },
  field: {
    flex: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
  },
  code: { fontFamily: fonts.mono, fontSize: 17, color: colors.foreground },
  input: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: 17,
    color: colors.foreground,
    paddingVertical: 14,
  },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.destructive,
  },
}))
