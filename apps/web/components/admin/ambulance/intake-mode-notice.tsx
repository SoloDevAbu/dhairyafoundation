import { IconInfoCircle } from "@tabler/icons-react"

import type { IntakeMode } from "@workspace/shared"
import { Alert, AlertDescription } from "@workspace/ui/components/alert"

const TEXT: Record<Exclude<IntakeMode, "v2">, string> = {
  legacy:
    "The booking system is still in old mode, so the app cannot create new city requests yet.",
  paused:
    "New ambulance requests are paused. Bookings already made still continue.",
}

/** Says when new ambulance requests are not being taken. */
export function IntakeModeNotice({ mode }: { mode: IntakeMode | null }) {
  if (mode === null || mode === "v2") return null
  return (
    <Alert>
      <IconInfoCircle aria-hidden />
      <AlertDescription>{TEXT[mode]}</AlertDescription>
    </Alert>
  )
}
