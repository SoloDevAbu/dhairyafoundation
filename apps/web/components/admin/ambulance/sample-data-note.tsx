import { IconFlask } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

/** Marks Ambulance V2 admin pages that still run on sample data. */
export function SampleDataNote() {
  return (
    <Alert>
      <IconFlask aria-hidden />
      <AlertDescription>
        Sample data. Ambulance V2 backend (Phases 12–19) is not built yet; actions
        here change this page only.
      </AlertDescription>
    </Alert>
  )
}
