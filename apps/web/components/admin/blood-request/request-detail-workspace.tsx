"use client"

import { useState } from "react"
import { toast } from "sonner"

import {
  BLOOD_REQUEST_STATUS_META,
  type BloodRequestDetail,
} from "@/lib/admin-blood-requests-content"

import { MatchingDonorsPanel } from "./matching-donors-panel"
import { RequestDetailHeader } from "./request-detail-header"
import { RequestNotes } from "./request-notes"
import { RequestPatientCard } from "./request-patient-card"
import { RequestStatusFlow } from "./request-status-flow"

export function RequestDetailWorkspace({
  request,
}: {
  request: BloodRequestDetail
}) {
  const [status, setStatus] = useState(request.status)

  return (
    <>
      <RequestDetailHeader request={request} status={status} />
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="grid gap-5">
          <RequestPatientCard request={request} />
          <RequestStatusFlow
            status={status}
            onChange={(next) => {
              // TODO(data): update blood_requests.status.
              setStatus(next)
              toast.success(
                `Status set to ${BLOOD_REQUEST_STATUS_META[next].label}`
              )
            }}
          />
          <RequestNotes initial={request.notes} />
        </div>
        <MatchingDonorsPanel request={request} />
      </div>
    </>
  )
}
