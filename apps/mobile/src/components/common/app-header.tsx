import { Asterisk, Phone } from "lucide-react-native"
import { Linking, Text, View } from "react-native"

import { PressableArea } from "@/components/ui/pressable-area"
import { showAlert } from "@/lib/app-alert"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export const SOS_NUMBER = "108"

export function callSos() {
  Linking.openURL(`tel:${SOS_NUMBER}`).catch(() =>
    showAlert(
      "Unable to place call",
      `Please dial ${SOS_NUMBER} from your phone.`
    )
  )
}

/** Brand row with logo and the SOS call chip. */
export function AppHeader() {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={styles.row}>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Asterisk
            size={20}
            color={colors.primaryForeground}
            strokeWidth={3}
          />
        </View>
        <View>
          <Text style={styles.name}>Dhairya Helpline</Text>
          <Text style={styles.tag}>24/7 Ambulance Dispatch</Text>
        </View>
      </View>
      <PressableArea
        onPress={callSos}
        style={styles.sos}
        accessibilityRole="button"
        accessibilityLabel={`Call emergency number ${SOS_NUMBER}`}
        hitSlop={8}
      >
        <Phone size={14} color={colors.primary} />
        <Text style={styles.sosText}>SOS {SOS_NUMBER}</Text>
      </PressableArea>
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontFamily: fonts.titleSemi, fontSize: 16, color: colors.foreground },
  tag: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  sos: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sosText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.primary },
}))
