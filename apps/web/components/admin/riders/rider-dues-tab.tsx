import Link from "next/link"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  LEDGER_LABELS,
  PAYMENT_STATUS_LABELS,
  SETTLEMENT_METHOD_LABELS,
  signed,
  type RiderDues,
} from "@/lib/admin/rider-dues-meta"
import { formatDateTime, formatPaise } from "@/lib/admin/rider-meta"
import type { RiderDetail } from "@/lib/admin/riders"

import { AdminLoadError } from "../admin-load-error"
import { SettlementDialog } from "./settlement-dialog"

const CARD = "overflow-x-auto rounded-lg ring-1 ring-border"
const EMPTY = "text-sm text-muted-foreground"
const NUM = "text-right font-mono text-sm"

/** Dues block, cash settlement, payments and the full dues history. */
export function RiderDuesTab({
  rider: r,
  dues,
}: {
  rider: RiderDetail
  dues: RiderDues | { error: true }
}) {
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/70 p-3.5">
        <div className="text-sm">
          <p className="font-semibold">
            {formatPaise(r.commissionDuePaise)} due to the NGO
          </p>
          <p className="text-muted-foreground">
            {r.isDuesBlocked
              ? "Blocked until all dues are paid."
              : r.commissionDuePaise > 0
                ? "Not blocked for dues."
                : "Nothing to pay."}
          </p>
        </div>
        <SettlementDialog
          riderId={r.id}
          riderName={r.name}
          duePaise={r.commissionDuePaise}
        />
      </div>

      {"error" in dues ? (
        <AdminLoadError />
      ) : (
        <>
          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Payments</h3>
            {dues.settlements.length === 0 ? (
              <p className={EMPTY}>No dues paid yet.</p>
            ) : (
              <div className={CARD}>
                <Table className="min-w-[38rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>How</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dues.settlements.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>{formatDateTime(s.at)}</TableCell>
                        <TableCell className={NUM}>
                          {formatPaise(s.amountPaise)}
                        </TableCell>
                        <TableCell>
                          {SETTLEMENT_METHOD_LABELS[s.method]}
                          {s.recordedBy ? (
                            <span className="block text-xs text-muted-foreground">
                              {s.recordedBy}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>{PAYMENT_STATUS_LABELS[s.status]}</TableCell>
                        <TableCell className="max-w-[14rem] break-words whitespace-normal">
                          {s.notes ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-semibold">Dues history</h3>
            {dues.ledger.length === 0 ? (
              <p className={EMPTY}>No entries yet.</p>
            ) : (
              <div className={CARD}>
                <Table className="min-w-[44rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Entry</TableHead>
                      <TableHead className="text-right">Commission</TableHead>
                      <TableHead className="text-right">Due after</TableHead>
                      <TableHead className="text-right">
                        Online earnings
                      </TableHead>
                      <TableHead className="text-right">Unpaid trips</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dues.ledger.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell>{formatDateTime(e.createdAt)}</TableCell>
                        <TableCell className="whitespace-normal">
                          {LEDGER_LABELS[e.type]}
                          {e.booking ? (
                            <Link
                              href={`/admin/bookings/${e.booking.id}`}
                              className="block font-mono text-xs text-primary hover:underline"
                            >
                              {e.booking.code}
                            </Link>
                          ) : null}
                          {e.notes ? (
                            <span className="block text-xs break-words text-muted-foreground">
                              {e.notes}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className={NUM}>
                          {signed(e.commissionDeltaPaise, formatPaise)}
                        </TableCell>
                        <TableCell className={NUM}>
                          {formatPaise(e.dueAfterPaise)}
                        </TableCell>
                        <TableCell className={NUM}>
                          {signed(e.earningsDeltaPaise, formatPaise)}
                        </TableCell>
                        <TableCell className={NUM}>
                          {e.unpaidRidesAfter}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
          <p className="text-xs text-muted-foreground">
            Shows the latest 50 rows of each list.
          </p>
        </>
      )}
    </div>
  )
}
