"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Switch } from "@workspace/ui/components/switch"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import type { ServiceCity } from "@/lib/admin-ambulance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/**
 * Service cities (W11): the pickup city decides who gets a request.
 * Deactivating previews the impact first; history keeps its references.
 * Mock until `admin_manage_service_city` exists.
 */
export function ServiceCitiesTable({ initial }: { initial: ServiceCity[] }) {
  const [cities, setCities] = React.useState(initial)
  const [pending, setPending] = React.useState<ServiceCity | null>(null)

  const setActive = (id: string, active: boolean) => {
    setCities((list) => list.map((c) => (c.id === id ? { ...c, active } : c)))
  }

  const onToggle = (city: ServiceCity, next: boolean) => {
    if (next) {
      setActive(city.id, true)
      toast.success(`${city.name} is active: new requests from here reach its drivers`)
      return
    }
    setPending(city)
  }

  return (
    <>
      <AdminTableCard minWidth="56rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>City</TableHead>
            <TableHead className={ADMIN_TH}>Boundary</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Approved drivers</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Eligible now</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Open requests</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Bookings (30 d)</TableHead>
            <TableHead className={ADMIN_TH}>Active</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cities.map((c) => (
            <TableRow key={c.id}>
              <TableCell>
                <p className="font-semibold">{c.name}</p>
                <p className="font-mono text-xs text-muted-foreground">{c.code}</p>
              </TableCell>
              <TableCell className="max-w-64 text-sm text-muted-foreground">{c.boundary}</TableCell>
              <TableCell className="text-right font-mono">{c.approvedDrivers}</TableCell>
              <TableCell className="text-right font-mono">
                {c.eligibleNow === 0 && c.active ? (
                  <TonePill tone="warning" size="sm">0 · no coverage</TonePill>
                ) : (
                  c.eligibleNow
                )}
              </TableCell>
              <TableCell className="text-right font-mono">{c.openRequests}</TableCell>
              <TableCell className="text-right font-mono">{c.bookings30d}</TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={c.active}
                    onCheckedChange={(v) => onToggle(c, v)}
                    aria-label={`${c.name} active`}
                  />
                  <span className="text-xs text-muted-foreground">
                    {c.active ? "Active" : "Inactive"}
                  </span>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </AdminTableCard>

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {pending?.name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="grid gap-2 text-sm">
                <p>Pickups in this city will be rejected as unsupported. Impact right now:</p>
                <ul className="list-disc pl-5">
                  <li>{pending?.approvedDrivers} approved drivers stop getting new requests</li>
                  <li>{pending?.openRequests} open requests keep collecting until they close</li>
                  <li>{pending?.upcomingBookings} confirmed bookings stay valid and serviceable</li>
                </ul>
                <p>Past requests and bookings keep their city.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep active</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pending) {
                  setActive(pending.id, false)
                  toast.success(`${pending.name} deactivated`)
                }
                setPending(null)
              }}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
