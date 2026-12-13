import { IconCheck } from "@tabler/icons-react"

import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { cn } from "@workspace/ui/lib/utils"

import {
  BLOOD_REQUEST_STATUSES,
  BLOOD_REQUEST_STATUS_META,
  type BloodRequestStatus,
} from "@/lib/admin-blood-requests-content"

import { DashboardCard } from "../dashboard-card"

export function RequestStatusFlow({
  status,
  onChange,
}: {
  status: BloodRequestStatus
  onChange: (next: BloodRequestStatus) => void
}) {
  const current = BLOOD_REQUEST_STATUSES.indexOf(status)

  return (
    <DashboardCard
      title="Request Status Flow"
      className="h-auto"
      action={
        <NativeSelect
          aria-label="Change request status"
          className="[&_select]:h-9 [&_select]:bg-card"
          value={status}
          onChange={(e) => onChange(e.target.value as BloodRequestStatus)}
        >
          {BLOOD_REQUEST_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {BLOOD_REQUEST_STATUS_META[s].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      }
    >
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BLOOD_REQUEST_STATUSES.map((s, i) => {
          const state =
            i < current ? "done" : i === current ? "current" : "upcoming"
          return (
            <li
              key={s}
              aria-current={state === "current" ? "step" : undefined}
              className={cn(
                "flex h-9 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold",
                state === "done" && "bg-success/10 text-success",
                state === "current" && "bg-primary text-primary-foreground",
                state === "upcoming" && "bg-primary/5 text-muted-foreground"
              )}
            >
              {i + 1}. {BLOOD_REQUEST_STATUS_META[s].step}
              {state === "done" ? (
                <>
                  <IconCheck className="size-3.5" aria-hidden />
                  <span className="sr-only">(done)</span>
                </>
              ) : null}
            </li>
          )
        })}
      </ol>
    </DashboardCard>
  )
}
