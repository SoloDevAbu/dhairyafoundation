import { IconPencil } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import type { FacilityRow } from "@/lib/admin/coverage-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { FacilityActiveSwitch } from "./facility-active-switch"
import { FacilityFormDialog } from "./facility-form-dialog"

/** Facility catalogue (W11): drivers declare, admins verify per ambulance. */
export function FacilitiesTable({ facilities }: { facilities: FacilityRow[] }) {
  return (
    <AdminTableCard minWidth="40rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Facility</TableHead>
          <TableHead className={ADMIN_TH}>Code</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>
            Verified ambulances
          </TableHead>
          <TableHead className={ADMIN_TH}>Active</TableHead>
          <TableHead className={ADMIN_TH}>Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {facilities.map((f) => (
          <TableRow key={f.id}>
            <TableCell className="font-medium">{f.label}</TableCell>
            <TableCell className="font-mono text-sm text-muted-foreground">
              {f.code}
            </TableCell>
            <TableCell className="text-right font-mono">
              {f.verifiedAmbulances}
            </TableCell>
            <TableCell>
              <FacilityActiveSwitch facility={f} />
            </TableCell>
            <TableCell>
              <FacilityFormDialog
                key={f.label}
                facility={f}
                trigger={
                  <Button variant="outline" size="sm">
                    <IconPencil data-icon="inline-start" aria-hidden />
                    Rename
                  </Button>
                }
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </AdminTableCard>
  )
}
