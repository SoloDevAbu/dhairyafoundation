"use client"

import * as React from "react"
import { IconSearch } from "@tabler/icons-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import type { Rider } from "@/lib/admin-riders-content"

import { SectionHeader } from "../section-header"
import { RidersTable } from "./riders-table"

export function RidersWorkspace({ riders }: { riders: Rider[] }) {
  const [query, setQuery] = React.useState("")

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return riders
    const digits = q.replace(/\D/g, "")
    return riders.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.vehicleType.toLowerCase().includes(q) ||
        r.registration.toLowerCase().includes(q) ||
        (digits.length > 0 && r.phone.replace(/\D/g, "").includes(digits))
    )
  }, [riders, query])

  return (
    <>
      <SectionHeader
        as="page"
        title="Ambulance Riders (Drivers)"
        description="Drivers on the ambulance app. Click a rider to see their full profile."
        action={
          <InputGroup className="h-10 w-full bg-card sm:w-72">
            <InputGroupAddon>
              <IconSearch aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              placeholder="Search driver, vehicle, or city…"
              aria-label="Search riders by driver, vehicle or city"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </InputGroup>
        }
      />
      <RidersTable items={visible} />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {visible.length} of {riders.length} riders.
      </p>
    </>
  )
}
