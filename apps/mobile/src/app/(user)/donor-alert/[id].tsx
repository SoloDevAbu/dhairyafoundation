import { router, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { ActivityIndicator, Text } from "react-native"

import { ScreenContainer, ScreenHeader } from "@/components/common"
import { Button, Card } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import type { DonorAnswer } from "@/features/blood/donor-alert"
import { DonorAlertView } from "@/features/blood/donor-alert-view"
import { showAlert } from "@/lib/app-alert"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { getDonorAlerts, sayNo, sayYes } from "@/services/donor-alerts"

/** A matching donor answers an emergency blood alert. `id` = the request. */
export default function DonorAlertScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const userId = useAuth().session?.user.id ?? null
  const { data, error, loading, reload } = useLoad(
    userId ? `${userId}:${id}` : null,
    () => getDonorAlerts(userId!, id)
  )
  const [saving, setSaving] = useState<DonorAnswer | null>(null)
  const alert = data?.[0]

  const answer = async (value: DonorAnswer) => {
    if (saving || !userId) return
    setSaving(value)
    const result = await (value === "yes" ? sayYes : sayNo)(userId, id)
    if (result.ok) await reload()
    setSaving(null)
    if (!result.ok) showAlert("Your answer was not saved", result.message)
  }

  return (
    <ScreenContainer header={<ScreenHeader title="Blood Needed" />}>
      {alert ? (
        <DonorAlertView alert={alert} saving={saving} onAnswer={answer} />
      ) : loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Card>
          <Text style={styles.title}>
            {error ? "Couldn't load this request" : "Request not found"}
          </Text>
          <Text style={styles.muted}>
            {error?.message ??
              "This alert is old or was not sent to you. Thank you for being ready to help."}
          </Text>
          {error ? (
            <Button label="Try Again" variant="secondary" onPress={reload} />
          ) : (
            <Button
              label="Back to Blood"
              variant="secondary"
              onPress={() => router.replace("/blood")}
            />
          )}
        </Card>
      )}
    </ScreenContainer>
  )
}

const useStyles = makeStyles((colors) => ({
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
}))
