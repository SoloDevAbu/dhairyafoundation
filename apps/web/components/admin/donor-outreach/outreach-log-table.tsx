import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  OUTREACH_OUTCOME_META,
  type OutreachLogEntry,
} from "@/lib/admin-donor-outreach-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatTime } from "../format"
import { TonePill } from "../tone-pill"

export function OutreachLogTable({
  title,
  summary,
  items,
}: {
  title: string
  /** Shown top-right, e.g. "Today: 42 Donors Contacted". */
  summary?: string
  items: OutreachLogEntry[]
}) {
  return (
    <section
      aria-labelledby="outreach-log-title"
      className="grid overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5">
        <h2 id="outreach-log-title" className="font-semibold">
          {title}
        </h2>
        {summary ? (
          <p className="font-mono text-xs text-muted-foreground">{summary}</p>
        ) : null}
      </header>
      <AdminTableCard
        minWidth="60rem"
        className="rounded-none ring-0 [&_thead]:border-t"
      >
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Timestamp</TableHead>
            <TableHead className={ADMIN_TH}>Donor</TableHead>
            <TableHead className={ADMIN_TH}>Request ID</TableHead>
            <TableHead className={ADMIN_TH}>Channel</TableHead>
            <TableHead className={ADMIN_TH}>Outcome</TableHead>
            <TableHead className={ADMIN_TH}>Admin</TableHead>
            <TableHead className={ADMIN_TH}>Note</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((e) => {
            const outcome = OUTREACH_OUTCOME_META[e.outcome]
            return (
              <TableRow key={e.id}>
                <TableCell className="py-3 font-mono tabular-nums">
                  <time dateTime={e.at}>{formatTime(e.at)}</time>
                </TableCell>
                <TableCell>
                  {e.donor} ({e.bloodGroup})
                </TableCell>
                <TableCell className="font-mono">{e.requestId}</TableCell>
                <TableCell>{e.channel}</TableCell>
                <TableCell>
                  <TonePill tone={outcome.tone} size="sm">
                    {outcome.label}
                  </TonePill>
                </TableCell>
                <TableCell>{e.admin}</TableCell>
                <TableCell className="min-w-56 whitespace-normal">
                  {e.note}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </AdminTableCard>
    </section>
  )
}
