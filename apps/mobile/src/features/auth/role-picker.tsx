import { Truck, UserRound } from "lucide-react-native"
import { Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export type Role = "user" | "rider"

const roles = [
  { value: "user", label: "User / Patient", Icon: UserRound },
  { value: "rider", label: "Driver / Rider", Icon: Truck },
] as const

export function RolePicker({
  value,
  onChange,
}: {
  value: Role
  onChange: (role: Role) => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Login As</Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {roles.map((r) => (
          <RoleOption
            key={r.value}
            {...r}
            active={value === r.value}
            onPress={() => onChange(r.value)}
          />
        ))}
      </View>
    </View>
  )
}

function RoleOption({
  label,
  Icon,
  active,
  onPress,
}: {
  label: string
  Icon: (typeof roles)[number]["Icon"]
  active: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const tint = active ? colors.primary : colors.mutedForeground

  return (
    <PressableArea
      onPress={onPress}
      style={[
        styles.flex,
        styles.option,
        active ? styles.optionActive : styles.optionIdle,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
    >
      <Icon size={16} color={tint} />
      <Text style={[styles.label, { color: tint }]}>{label}</Text>
    </PressableArea>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 8 },
  heading: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    color: colors.mutedForeground,
  },
  row: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  option: {
    minHeight: 48,
    borderRadius: radius.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  optionIdle: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  optionActive: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  label: { fontFamily: fonts.bodySemi, fontSize: 14 },
}))
