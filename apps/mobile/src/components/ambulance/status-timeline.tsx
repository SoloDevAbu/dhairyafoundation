import { Check } from "lucide-react-native"
import { Text, View } from "react-native"

import { fonts } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export type TimelineStep = { label: string; detail?: string; state: "done" | "now" | "next" }

/** Vertical steps: done (green tick), now (red ring), next (grey). */
export function StatusTimeline({ steps }: { steps: TimelineStep[] }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View accessibilityRole="list">
      {steps.map((s, i) => (
        <View key={s.label} style={styles.row} accessibilityRole="text">
          <View style={styles.rail}>
            <View
              style={[
                styles.node,
                s.state === "done" && styles.nodeDone,
                s.state === "now" && styles.nodeNow,
              ]}
            >
              {s.state === "done" ? (
                <Check size={12} color={colors.primaryForeground} strokeWidth={3} />
              ) : null}
            </View>
            {i < steps.length - 1 ? (
              <View style={[styles.line, s.state === "done" && styles.lineDone]} />
            ) : null}
          </View>
          <View style={styles.body}>
            <Text style={[styles.label, s.state === "next" && styles.muted]}>
              {s.label}
            </Text>
            {s.detail ? <Text style={styles.detail}>{s.detail}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", gap: 12, minHeight: 44 },
  rail: { alignItems: "center", width: 20 },
  node: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  nodeDone: { backgroundColor: colors.successSolid, borderColor: colors.successSolid },
  nodeNow: { borderColor: colors.primary, borderWidth: 5 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  lineDone: { backgroundColor: colors.successSolid },
  body: { flex: 1, paddingBottom: 12 },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.foreground },
  muted: { color: colors.mutedForeground, fontFamily: fonts.bodyMedium },
  detail: { fontFamily: fonts.body, fontSize: 12, color: colors.mutedForeground },
}))
