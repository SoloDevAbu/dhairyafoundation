import { Eye, EyeOff } from "lucide-react-native"
import { type ComponentProps, useState } from "react"

import { Input } from "@/components/ui/input"
import { PressableArea } from "@/components/ui/pressable-area"
import { useTheme } from "@/lib/theme-provider"

/** Input with a show / hide password toggle. */
export function PasswordInput(
  props: Omit<ComponentProps<typeof Input>, "secureTextEntry" | "right">
) {
  const { colors } = useTheme()
  const [show, setShow] = useState(false)
  return (
    <Input
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!show}
      right={
        <PressableArea
          onPress={() => setShow((s) => !s)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={show ? "Hide password" : "Show password"}
        >
          {show ? (
            <EyeOff size={20} color={colors.mutedForeground} />
          ) : (
            <Eye size={20} color={colors.mutedForeground} />
          )}
        </PressableArea>
      }
    />
  )
}
