import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { getErrorMessage } from "@/lib/api/error-messages"

/** Shown in place of a list or page that could not be loaded. */
export function AdminLoadError() {
  return (
    <Alert variant="destructive">
      <IconAlertTriangle aria-hidden />
      <AlertDescription>{getErrorMessage("INTERNAL_ERROR")}</AlertDescription>
    </Alert>
  )
}
