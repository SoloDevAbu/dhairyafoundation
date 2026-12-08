import Link from "next/link"

import { Button } from "@workspace/ui/components/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  AID_STATUS_META,
  URGENCY_META,
  type AidApplication,
  type AidStatus,
} from "@/lib/admin-aid-applications-content"

import { formatValue } from "../format"
import { TonePill } from "../tone-pill"

/** Next step for each status: primary actions need attention now. */
const NEXT_ACTION: Record<
  AidStatus,
  { label: string; variant: "default" | "outline" }
> = {
  new: { label: "Assign", variant: "default" },
  under_verification: { label: "Review", variant: "default" },
  committee_review: { label: "Review", variant: "default" },
  approved: { label: "Pay Hospital", variant: "outline" },
  partially_approved: { label: "View", variant: "outline" },
  paid: { label: "Receipt", variant: "outline" },
  closed: { label: "View", variant: "outline" },
}

const HEAD = "h-11 text-xs font-semibold whitespace-nowrap"

export function AidApplicationsTable({ items }: { items: AidApplication[] }) {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table className="min-w-[68rem]">
        <TableHeader className="bg-secondary/70">
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(HEAD, "pl-4")}>Application ID</TableHead>
            <TableHead className={HEAD}>Patient</TableHead>
            <TableHead className={HEAD}>Hospital</TableHead>
            <TableHead className={HEAD}>City</TableHead>
            <TableHead className={HEAD}>Disease / Treatment</TableHead>
            <TableHead className={cn(HEAD, "text-right")}>
              Amount Requested
            </TableHead>
            <TableHead className={HEAD}>Urgency</TableHead>
            <TableHead className={HEAD}>Status</TableHead>
            <TableHead className={HEAD}>Assigned Verifier</TableHead>
            <TableHead className={cn(HEAD, "text-right")}>
              Days Pending
            </TableHead>
            <TableHead className={cn(HEAD, "pr-4 text-right")}>
              Action
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={11}
                className="py-10 text-center text-muted-foreground"
              >
                No applications match these filters.
              </TableCell>
            </TableRow>
          ) : (
            items.map((app) => {
              const status = AID_STATUS_META[app.status]
              const urgency = URGENCY_META[app.urgency]
              const action = NEXT_ACTION[app.status]
              return (
                <TableRow key={app.id}>
                  <TableCell className="pl-4 font-mono text-xs font-semibold">
                    <Link
                      href={`/admin/aid-applications/${app.id}`}
                      className="underline-offset-4 hover:text-primary hover:underline"
                    >
                      {app.id}
                    </Link>
                  </TableCell>
                  <TableCell className="py-3">
                    <div className="grid gap-0.5">
                      <span>{app.patient}</span>
                      <span className="text-xs font-medium text-muted-foreground">
                        Source: {app.source}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>{app.hospital}</TableCell>
                  <TableCell>{app.city}</TableCell>
                  <TableCell>{app.treatment}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatValue(app.amountRequested, "inr")}
                  </TableCell>
                  <TableCell>
                    <TonePill tone={urgency.tone} size="sm">
                      {urgency.label}
                    </TonePill>
                  </TableCell>
                  <TableCell>
                    <TonePill tone={status.tone} size="sm">
                      {status.label}
                    </TonePill>
                  </TableCell>
                  <TableCell
                    className={cn(!app.verifier && "text-muted-foreground")}
                  >
                    {app.verifier ?? "Unassigned"}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {app.daysPending}d
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <Button size="sm" variant={action.variant} asChild>
                      <Link
                        href={`/admin/aid-applications/${app.id}`}
                        aria-label={`${action.label} ${app.id}`}
                      >
                        {action.label}
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </div>
  )
}
