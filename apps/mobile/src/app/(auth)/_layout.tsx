import { Stack } from "expo-router/stack"
import { useTheme } from "@/lib/theme-provider"

export default function AuthLayout() {
  const { colors } = useTheme()
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  )
}
