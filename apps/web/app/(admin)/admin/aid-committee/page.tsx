import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { CommitteeQueue } from "@/components/admin/aid-queue/committee-queue"
import { formatValue } from "@/components/admin/format"
import {
  aidQueueMatches,
  listCommitteeQueue,
  parseAidUrgency,
} from "@/lib/admin/aid"
import { COMMITTEE_FILTERS, type CommitteeFilter } from "@/lib/admin/aid-meta"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Committee Approvals",
  description: "Verified medical aid cases waiting for a committee decision.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

export default async function CommitteeApprovalsPage({
  searchParams,
}: PageProps<"/admin/aid-committee">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const urgency = parseAidUrgency(one(params.urgency))
  const raw = one(params.status)
  const filter: CommitteeFilter = COMMITTEE_FILTERS.includes(
    raw as CommitteeFilter
  )
    ? (raw as CommitteeFilter)
    : "awaiting"

  const queue = await listCommitteeQueue()

  if ("error" in queue) {
    return (
      <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {getErrorMessage("INTERNAL_ERROR")}
          </AlertDescription>
        </Alert>
      </main>
    )
  }

  const keep = (item: (typeof queue.awaiting)[number]) =>
    (!urgency || item.urgency === urgency) && aidQueueMatches(item, query)
  const awaiting = queue.awaiting.filter(keep)
  const decided = queue.decided.filter(keep)

  const requested = queue.awaiting.reduce(
    (sum, i) => sum + i.amountRequested,
    0
  )
  const sanctioned = queue.decided.reduce(
    (sum, i) => sum + (i.approvedAmount ?? 0),
    0
  )
  const rejected = queue.decided.filter((i) => i.status === "rejected").length
  const critical = queue.awaiting.filter((i) => i.urgency === "critical").length

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <CommitteeQueue
        items={filter === "awaiting" ? awaiting : decided}
        counts={{ awaiting: awaiting.length, decided: decided.length }}
        filter={filter}
        query={query}
        urgency={urgency}
        stats={[
          {
            label: "Awaiting decision",
            value: String(queue.awaiting.length),
            note: critical ? `${critical} critical` : "None critical",
            noteTone: critical ? "primary" : "neutral",
            icon: "file-search",
            iconTone: "tertiary",
          },
          {
            label: "Amount requested",
            value: formatValue(requested, "inr"),
            note: "Across cases awaiting decision",
            noteTone: "neutral",
            icon: "currency",
            iconTone: "warning",
            mono: true,
          },
          {
            label: "Sanctioned",
            value: formatValue(sanctioned, "inr"),
            note: `Last ${queue.decided.length} decisions`,
            noteTone: "success",
            icon: "building-bank",
            iconTone: "success",
            mono: true,
          },
          {
            label: "Rejected",
            value: String(rejected),
            note: `of the last ${queue.decided.length} decisions`,
            noteTone: "neutral",
            icon: "shield",
            iconTone: "neutral",
          },
        ]}
      />
    </main>
  )
}
