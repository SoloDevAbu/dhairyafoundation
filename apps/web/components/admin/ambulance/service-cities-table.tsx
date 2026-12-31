import { IconPencil } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import type { ServiceCityRow } from "@/lib/admin/coverage-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { CityActiveButton } from "./city-active-button"
import { CityFormDialog } from "./city-form-dialog"

/** Service cities (W11): the pickup city decides which drivers are asked. */
export function ServiceCitiesTable({ cities }: { cities: ServiceCityRow[] }) {
  return (
    <AdminTableCard minWidth="56rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>City</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>
            Approved drivers
          </TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>
            Requests on
          </TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>
            Open requests
          </TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>
            Upcoming bookings
          </TableHead>
          <TableHead className={ADMIN_TH}>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {cities.map((c) => (
          <TableRow key={c.id}>
            <TableCell>
              <p className="font-semibold">{c.label}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {c.code}
              </p>
            </TableCell>
            <TableCell>
              <TonePill tone={c.active ? "success" : "neutral"} size="sm">
                {c.active ? "Active" : "Inactive"}
              </TonePill>
            </TableCell>
            <TableCell className="text-right font-mono">
              {c.approvedDrivers}
            </TableCell>
            <TableCell className="text-right font-mono">
              {c.active && c.takingRequests === 0 ? (
                <TonePill tone="warning" size="sm">
                  0 · no coverage
                </TonePill>
              ) : (
                c.takingRequests
              )}
            </TableCell>
            <TableCell className="text-right font-mono">
              {c.openRequests}
            </TableCell>
            <TableCell className="text-right font-mono">
              {c.upcomingBookings}
            </TableCell>
            <TableCell>
              <div className="flex gap-2">
                <CityFormDialog
                  key={c.label}
                  city={c}
                  trigger={
                    <Button variant="outline" size="sm">
                      <IconPencil data-icon="inline-start" aria-hidden />
                      Edit
                    </Button>
                  }
                />
                <CityActiveButton city={c} />
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </AdminTableCard>
  )
}
