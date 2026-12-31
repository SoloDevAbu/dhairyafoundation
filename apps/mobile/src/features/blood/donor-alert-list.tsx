import { router, useFocusEffect } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import { useCallback } from "react"
import { Text, View } from "react-native"

import { Badge, Card, PressableArea } from "@/components/ui"
import { useAuth } from "@/features/auth/auth-context"
import { type DonorAlert, sentAgo } from "@/features/blood/donor-alert"
import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"
import { useLoad } from "@/lib/use-load"
import { getDonorAlerts } from "@/services/donor-alerts"

/** Top of the Blood tab: people who need this donor's blood. Hidden if none. */
export function DonorAlerts() {
  const userId = useAuth().session?.user.id ?? null
  const { data, reload } = useLoad(
    userId,
    () => getDonorAlerts(userId!),
    60_000
  )
  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload])
  )
  return <DonorAlertList alerts={data ?? []} />
}

export function DonorAlertList({ alerts }: { alerts: DonorAlert[] }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const shown = alerts.filter((a) => a.answer !== "no")
  if (!shown.length) return null
  return (
    <Card>
      <Text style={styles.title} accessibilityRole="header">
        Can you donate blood?
      </Text>
      {shown.map((a) => (
        <PressableArea
          key={a.requestId}
          onPress={() =>
            router.push({
              pathname: "/donor-alert/[id]",
              params: { id: a.requestId },
            })
          }
          style={styles.row}
          accessibilityRole="button"
          accessibilityLabel={`${a.text} ${a.answer === "yes" ? "You said yes." : "Open to answer."}`}
        >
          <View style={styles.flex}>
            <Text style={styles.name}>
              {a.details
                ? `${a.bloodGroup} · ${a.details.patientName}`
                : `${a.bloodGroup} blood needed`}
            </Text>
            <Text style={styles.hint}>
              {a.details ? `${a.details.hospital} · ` : ""}
              {sentAgo(a.sentAt)}
            </Text>
          </View>
          <Badge
            tone={a.answer === "yes" ? "success" : "primary"}
            label={a.answer === "yes" ? "You said yes" : "Answer"}
          />
          <ChevronRight size={18} color={colors.mutedForeground} />
        </PressableArea>
      ))}
    </Card>
  )
}

const useStyles = makeStyles((colors) => ({
  title: {
    fontFamily: fonts.titleSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  hint: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.mutedForeground,
  },
}))
