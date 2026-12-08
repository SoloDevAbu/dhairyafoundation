import {
  APPLICATION_STATUS_META,
  type ApplicationStatus,
} from "@/lib/admin-donor-applications-content"

import { TonePill } from "../tone-pill"

export function ApplicationStatusBadge({
  status,
  className,
}: {
  status: ApplicationStatus
  className?: string
}) {
  const meta = APPLICATION_STATUS_META[status]

  return (
    <TonePill tone={meta.tone} className={className}>
      {meta.label}
    </TonePill>
  )
}
