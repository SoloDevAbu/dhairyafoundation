import {
  OTP_LENGTH,
  OTP_RESEND_SECONDS,
  otpVerifySchema,
} from "@workspace/shared/schemas"
import { router, useLocalSearchParams } from "expo-router"
import { ArrowLeft, ShieldCheck } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Alert, Text, View } from "react-native"

import { ScreenContainer } from "@/components/common"
import { Button, Card, PressableArea } from "@/components/ui"
import { OtpCells } from "@/features/auth/otp-cells"
import { useRiderVerification } from "@/features/rider/verification-context"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export default function OtpScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const {
    phone = "",
    role = "user",
    isNew,
  } = useLocalSearchParams<{
    phone: string
    role: string
    /** "1" when coming from Create Account. */
    isNew?: string
  }>()
  const { startApplication } = useRiderVerification()
  const [code, setCode] = useState("")
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [seconds, setSeconds] = useState(OTP_RESEND_SECONDS)

  useEffect(() => {
    if (seconds <= 0) return
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [seconds])

  const verify = (value = code) => {
    const parsed = otpVerifySchema.safeParse({ phone, otp: value })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message)
      return
    }
    setError(undefined)
    setLoading(true)
    setTimeout(() => {
      setLoading(false)
      if (role === "rider" && isNew === "1") {
        // New driver: upload documents for admin approval before any duty.
        startApplication()
        router.replace("/rider-documents")
      } else {
        router.replace(role === "rider" ? "/duty" : "/home")
      }
    }, 700)
  }

  return (
    <ScreenContainer>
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
        <View style={styles.icon}>
          <ShieldCheck size={28} color={colors.primary} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Verify your number
        </Text>
        <Text style={styles.subtitle}>
          Enter the {OTP_LENGTH}-digit code sent to{" "}
          <Text style={styles.mono}>+91 {phone}</Text>
        </Text>
      </View>

      <View>
        <Card>
          <OtpCells
            length={OTP_LENGTH}
            value={code}
            error={!!error}
            onChange={(v) => {
              setCode(v)
              if (error) setError(undefined)
            }}
            onDone={verify}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Button
            label="Verify & Continue"
            onPress={() => verify()}
            loading={loading}
          />
          <View style={styles.resendRow}>
            {seconds > 0 ? (
              <Text style={styles.muted}>
                Resend code in{" "}
                <Text style={styles.mono}>
                  0:{String(seconds).padStart(2, "0")}
                </Text>
              </Text>
            ) : (
              <PressableArea
                hitSlop={12}
                accessibilityRole="button"
                onPress={() => {
                  setCode("")
                  setSeconds(OTP_RESEND_SECONDS)
                  Alert.alert(
                    "Code sent",
                    `A new code was sent to +91 ${phone} (mock).`
                  )
                }}
              >
                <Text style={styles.link}>Resend code</Text>
              </PressableArea>
            )}
          </View>
        </Card>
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
  hero: { gap: 10 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontFamily: fonts.title, fontSize: 26, color: colors.foreground },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.mutedForeground,
  },
  mono: { fontFamily: fonts.mono, color: colors.foreground },
  error: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: colors.destructive,
  },
  resendRow: { alignItems: "center" },
  muted: {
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
