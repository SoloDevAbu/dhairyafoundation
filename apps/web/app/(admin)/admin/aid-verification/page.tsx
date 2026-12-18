import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { VerificationQueue } from "@/components/admin/aid-queue/verification-queue"
import {
  aidQueueMatches,
  listVerificationQueue,
  parseAidUrgency,
} from "@/lib/admin/aid"
import {
  CHECKLIST_ITEMS,
  VERIFICATION_FILTERS,
  type AidQueueItem,
  type VerificationFilter,
} from "@/lib/admin/aid-meta"
import { getErrorMessage } from "@/lib/api/error-messages"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Verification Queue",
  description: "Medical aid cases waiting for document and hospital checks.",
}

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined

const TESTS: Record<VerificationFilter, (item: AidQueueItem) => boolean> = {
  all: () => true,
  new: (item) => item.status === "new",
  in_progress: (item) =>
    item.status === "under_verification" &&
    item.checklistDone < CHECKLIST_ITEMS.length,
  ready: (item) => item.checklistDone === CHECKLIST_ITEMS.length,
}

const daysSince = (iso: string) =>
  Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)

export default async function VerificationQueuePage({
  searchParams,
}: PageProps<"/admin/aid-verification">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q)?.trim() ?? ""
  const urgency = parseAidUrgency(one(params.urgency))
  const raw = one(params.status)
  const filter: VerificationFilter = VERIFICATION_FILTERS.includes(
    raw as VerificationFilter
  )
    ? (raw as VerificationFilter)
    : "all"

  const queue = await listVerificationQueue()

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

  // Search and urgency narrow every tab; the tab counts follow them.
  const matching = queue.filter(
    (item) =>
      (!urgency || item.urgency === urgency) && aidQueueMatches(item, query)
  )
  const counts = Object.fromEntries(
    VERIFICATION_FILTERS.map((f) => [f, matching.filter(TESTS[f]).length])
  ) as Record<VerificationFilter, number>

  const critical = queue.filter((i) => i.urgency === "critical").length
  const overdue = queue.filter((i) => daysSince(i.createdAt) >= 2).length
  const ready = queue.filter(TESTS.ready).length

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <VerificationQueue
        items={matching.filter(TESTS[filter])}
        counts={counts}
        filter={filter}
        query={query}
        urgency={urgency}
        stats={[
          {
            label: "In queue",
            value: String(queue.length),
            note: `${queue.filter(TESTS.new).length} not started`,
            noteTone: "neutral",
            icon: "clipboard",
            iconTone: "primary",
          },
          {
            label: "Critical",
            value: String(critical),
            note: critical ? "Verify these first" : "None right now",
            noteTone: critical ? "primary" : "neutral",
            valueTone: critical ? "primary" : undefined,
            icon: "asterisk",
            iconTone: "primary",
          },
          {
            label: "Waiting 2+ days",
            value: String(overdue),
            note: overdue ? "Past the 2-day promise" : "All on time",
            noteTone: overdue ? "warning" : "success",
            icon: "phone",
            iconTone: "warning",
          },
          {
            label: "Ready for committee",
            value: String(ready),
            note: "All six checks done",
            noteTone: "success",
            icon: "circle-check",
            iconTone: "success",
          },
        ]}
      />
    </main>
  )
}
