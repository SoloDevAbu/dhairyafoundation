"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { IconChevronRight, IconStarFilled } from "@tabler/icons-react"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { APPROVAL_META, type Rider } from "@/lib/admin-riders-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { RiderAvatar } from "./rider-avatar"

const COLUMNS = [
  "Driver",
  "Vehicle Type",
  "City",
  "Rating",
  "Availability",
  "Approval",
]

const riderHref = (id: string) => `/admin/riders/${id}`

export function RidersTable({ items }: { items: Rider[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="52rem">
      <TableHeader>
        <TableRow>
          {COLUMNS.map((c) => (
            <TableHead key={c} className={ADMIN_TH}>
              {c}
            </TableHead>
          ))}
          <TableHead className="w-10">
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={COLUMNS.length + 1}
              className="py-10 text-center text-muted-foreground"
            >
              No riders match this search.
            </TableCell>
          </TableRow>
        ) : (
          items.map((r) => (
            <TableRow
              key={r.id}
              className="group cursor-pointer"
              // The name link is the accessible target; the row is a
              // larger mouse target for the same page.
              onClick={() => router.push(riderHref(r.id))}
            >
              <TableCell className="py-3">
                <div className="flex items-center gap-2.5">
                  <RiderAvatar name={r.name} />
                  <span className="grid gap-0.5">
                    <Link
                      href={riderHref(r.id)}
                      className="font-semibold underline-offset-4 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {r.name}
                    </Link>
                    <span className="font-mono text-xs text-muted-foreground">
                      {r.phone}
                    </span>
                  </span>
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {r.vehicleType} · {r.registration}
              </TableCell>
              <TableCell>{r.city}</TableCell>
              <TableCell className="font-mono whitespace-nowrap tabular-nums">
                <span className="inline-flex items-center gap-1">
                  {r.rating.toFixed(1)}
                  <IconStarFilled
                    className="size-3.5 text-warning"
                    aria-label="stars"
                  />
                </span>
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={r.online ? "success" : "primary"}>
                  {r.online ? "Online" : "Offline"}
                </TonePill>
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={APPROVAL_META[r.approval].tone}>
                  {APPROVAL_META[r.approval].label}
                </TonePill>
              </TableCell>
              <TableCell>
                <IconChevronRight
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </AdminTableCard>
  )
}
