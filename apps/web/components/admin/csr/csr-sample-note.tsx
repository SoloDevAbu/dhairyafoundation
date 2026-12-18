import { IconFlask } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

/** Marks CSR admin pages that run on sample data. */
export function CsrSampleNote() {
  return (
    <Alert>
      <IconFlask aria-hidden />
      <AlertDescription>
        Sample data. The CSR backend is not built yet; changes and uploads here stay
        in this browser tab and are lost on reload.
      </AlertDescription>
    </Alert>
  )
}
