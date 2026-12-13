import Link from "next/link"
import { IconArrowLeft, IconClipboardCheck } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { URGENCY_META } from "@/lib/admin-aid-applications-content"
import {
  BLOOD_REQUEST_STATUS_META,
  type BloodRequestDetail,
  type BloodRequestStatus,
} from "@/lib/admin-blood-requests-content"

import { TonePill } from "../tone-pill"

export function RequestDetailHeader({
  request,
  status,
}: {
  request: BloodRequestDetail
  status: BloodRequestStatus
}) {
  const urgency = URGENCY_META[request.urgency]
  const statusMeta = BLOOD_REQUEST_STATUS_META[status]

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b pb-4">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button variant="outline" asChild>
          <Link href="/admin/blood-requests">
            <IconArrowLeft data-icon="inline-start" aria-hidden />
            All Requests
          </Link>
        </Button>
        <h1 className="font-mono text-xl font-semibold sm:text-2xl">
          {request.id}
        </h1>
        <TonePill tone={urgency.tone} size="sm">
          {urgency.label}
        </TonePill>
        <TonePill tone={statusMeta.tone} size="sm">
          {statusMeta.label}
        </TonePill>
      </div>
      {/* TODO(admin): open the contact-outcome form (writes to outreach_log). */}
      <Button type="button">
        <IconClipboardCheck data-icon="inline-start" aria-hidden />
        Log Contact Outcome
      </Button>
    </header>
  )
}
