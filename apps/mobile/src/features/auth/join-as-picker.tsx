import { Truck, UserRound } from "lucide-react-native"
import { Text, View } from "react-native"

import { PressableArea } from "@/components/ui"
import type { Role } from "@/features/auth/role-picker"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

const options = [
  {
    value: "user",
    title: "User / Donor",
    description: "Book ambulance & request blood",
    Icon: UserRound,
  },
  {
    value: "rider",
    title: "Ambulance Driver",
    description: "Earn per km on verified trips",
    Icon: Truck,
  },
] as const

/** Large role cards for sign-up. */
export function JoinAsPicker({
  value,
  onChange,
}: {
  value: Role
  onChange: (role: Role) => void
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>
        I want to join as<Text style={{ color: colors.primary }}>*</Text>
      </Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {options.map(({ value: v, title, description, Icon }) => {
          const active = v === value
          const tint = active ? colors.primary : colors.foreground
          return (
            <PressableArea
              key={v}
              onPress={() => onChange(v)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={[styles.card, active ? styles.active : styles.idle]}
            >
              <Icon size={20} color={tint} />
              <Text style={[styles.title, { color: tint }]}>{title}</Text>
              <Text style={styles.description}>{description}</Text>
            </PressableArea>
          )
        })}
      </View>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 10 },
  heading: {
    fontFamily: fonts.bodySemi,
    fontSize: 14,
    color: colors.foreground,
  },
  row: { flexDirection: "row", gap: 10 },
  card: {
    flex: 1,
    minHeight: 112,
    borderRadius: radius.md,
    padding: 12,
    gap: 6,
  },
  idle: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  active: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  title: { fontFamily: fonts.titleSemi, fontSize: 16 },
  description: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
  },
}))
