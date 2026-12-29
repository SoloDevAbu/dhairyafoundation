import { Headset } from "lucide-react-native"
import { Linking, Text } from "react-native"

import { PressableArea } from "@/components/ui"
import { showAlert } from "@/lib/app-alert"
import { NGO_HELPLINE, NGO_HELPLINE_E164 } from "@/lib/contact"
import { fonts, radius } from "@/lib/theme"
import { makeStyles, useTheme } from "@/lib/theme-provider"

export function callHelpline() {
  Linking.openURL(`tel:${NGO_HELPLINE_E164}`).catch(() =>
    showAlert("Unable to place call", `Please dial ${NGO_HELPLINE}.`)
  )
}

/**
 * NGO helpline, always one tap away during booking (docs/user-booking-flow.md:
 * "Display the NGO phone action throughout").
 */
export function HelplineButton({ compact }: { compact?: boolean }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <PressableArea
      onPress={callHelpline}
      style={styles.btn}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Call NGO helpline ${NGO_HELPLINE}`}
    >
      <Headset size={18} color={colors.primary} />
      {compact ? null : <Text style={styles.text}>Helpline</Text>}
    </PressableArea>
  )
}

const useStyles = makeStyles((colors) => ({
  btn: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  text: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.primary },
}))
