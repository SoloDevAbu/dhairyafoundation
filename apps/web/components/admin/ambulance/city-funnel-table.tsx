import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { formatWait, type CityFunnelRow } from "@/lib/admin/dashboard-meta"

import { ADMIN_TH } from "../admin-table-card"

const COLUMNS = [
  "Requests",
  "Driver alerts",
  "Accepted",
  "Booked",
  "No drivers",
  "Expired",
  "First reply",
]

/** Each city's ambulance requests, from request to booking (dashboard). */
export function CityFunnelTable({ items }: { items: CityFunnelRow[] }) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No ambulance requests this month.
      </p>
    )
  }
  return (
    <Table className="min-w-[44rem]">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>City</TableHead>
          {COLUMNS.map((column) => (
            <TableHead key={column} className={`${ADMIN_TH} text-right`}>
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody className="[&_td]:text-right [&_td]:tabular-nums">
        {items.map((c) => (
          <TableRow key={c.id}>
            <TableHead scope="row" className="font-semibold">
              {c.city}
            </TableHead>
            <TableCell>{c.requests}</TableCell>
            <TableCell>{c.driversAlerted}</TableCell>
            <TableCell>{c.accepted}</TableCell>
            <TableCell>
              {c.booked}{" "}
              <span className="text-muted-foreground">
                ({c.bookedPercent}%)
              </span>
            </TableCell>
            <TableCell>{c.noDrivers}</TableCell>
            <TableCell>{c.expired}</TableCell>
            <TableCell>{formatWait(c.firstReplySeconds)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
