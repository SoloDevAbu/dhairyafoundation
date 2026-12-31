import { Switch as RNSwitch, type SwitchProps } from "react-native"
import { useTheme } from "@/lib/theme-provider"

/** Brand-coloured on/off switch. */
export function Switch(props: Omit<SwitchProps, "trackColor" | "thumbColor">) {
  const { colors } = useTheme()
  return (
    <RNSwitch
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={colors.card}
      ios_backgroundColor={colors.border}
      {...props}
    />
  )
}
