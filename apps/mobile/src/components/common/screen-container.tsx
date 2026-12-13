import type { ReactNode } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { makeStyles } from "@/lib/theme-provider"

type Props = {
  children: ReactNode
  /** Fixed bar above the scroll area (e.g. ScreenHeader). */
  header?: ReactNode
  /** Fixed bar below the scroll area (e.g. the main action button). */
  footer?: ReactNode
  /** Inside the bottom tab bar, which already handles the bottom inset. */
  inTabs?: boolean
}

/** Safe-area + keyboard-aware scrolling screen with brand background and responsive margins. */
export function ScreenContainer({ children, header, footer, inTabs }: Props) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const margin = width >= 600 ? 24 : 16

  return (
    <SafeAreaView
      style={styles.safe}
      edges={inTabs ? ["top"] : ["top", "bottom"]}
    >
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingHorizontal: margin },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
        {footer && (
          <View style={[styles.footer, { paddingHorizontal: margin }]}>
            <View style={styles.inner}>{footer}</View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingVertical: 16,
    gap: 24,
  },
  footer: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
  },
  inner: { width: "100%", maxWidth: 560, alignSelf: "center" },
}))
