"use client"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type { DonorRow } from "@/lib/admin/blood"
import { formatDay, formatPhone, timeAgo } from "@/lib/admin/rider-meta"
import { cooldownDaysLeft, formatBloodGroup } from "@/lib/blood-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { DonorActions } from "./donor-actions"

/** Blood donors with their verification / availability actions. */
export function DonorsTable({
  items,
  mode,
}: {
  items: DonorRow[]
  mode: "queue" | "list"
}) {
  return (
    <AdminTableCard minWidth="62rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Donor</TableHead>
          <TableHead className={ADMIN_TH}>Blood</TableHead>
          <TableHead className={ADMIN_TH}>Area</TableHead>
          <TableHead className={ADMIN_TH}>Last donated</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((d) => {
          const waitDays = cooldownDaysLeft(d.lastDonatedOn)
          return (
            <TableRow key={d.id}>
              <TableCell className="py-3">
                <span className="grid min-w-0">
                  <span className="truncate font-semibold">{d.name}</span>
                  <a
                    href={`tel:${d.phone}`}
                    className="font-mono text-xs text-muted-foreground hover:text-primary"
                  >
                    {formatPhone(d.phone)}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {d.age ? `${d.age} yrs · ` : ""}Registered{" "}
                    {timeAgo(d.createdAt)}
                    {d.hasAccount ? " · App account" : ""}
                  </span>
                </span>
              </TableCell>
              <TableCell className="font-bold whitespace-nowrap text-primary">
                {formatBloodGroup(d.bloodGroup)}
              </TableCell>
              <TableCell className="max-w-52">
                <span className="grid min-w-0">
                  <span className="truncate text-sm">{d.cityArea}</span>
                  {d.notes ? (
                    <span
                      className="truncate text-xs text-muted-foreground"
                      title={d.notes}
                    >
                      {d.notes}
                    </span>
                  ) : null}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid">
                  <span className="text-sm">
                    {d.lastDonatedOn ? formatDay(d.lastDonatedOn) : "Never"}
                  </span>
                  <span
                    className={cn(
                      "text-xs",
                      waitDays > 0 ? "text-warning" : "text-muted-foreground"
                    )}
                  >
                    {waitDays > 0 ? `${waitDays} days to go` : "Can donate"}
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="flex flex-wrap gap-1">
                  <TonePill
                    size="sm"
                    tone={d.isVerified ? "success" : "warning"}
                  >
                    {d.isVerified ? "Verified" : "Unverified"}
                  </TonePill>
                  <TonePill
                    size="sm"
                    tone={d.isAvailable ? "tertiary" : "neutral"}
                  >
                    {d.isAvailable ? "Available" : "Paused"}
                  </TonePill>
                </span>
              </TableCell>
              <TableCell className="text-right">
                <DonorActions donor={d} mode={mode} />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
