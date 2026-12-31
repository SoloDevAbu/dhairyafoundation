"use client"

import * as React from "react"
import { toast } from "sonner"

import { Switch } from "@workspace/ui/components/switch"

import { saveFacility } from "@/lib/admin/coverage-actions"
import type { FacilityRow } from "@/lib/admin/coverage-meta"
import { createIdempotencyKey } from "@/lib/api/idempotency"

/** Turns a catalogue facility on or off for new declarations. */
export function FacilityActiveSwitch({ facility }: { facility: FacilityRow }) {
  const [active, setActive] = React.useOptimistic(facility.active)
  const [pending, startTransition] = React.useTransition()

  return (
    <Switch
      checked={active}
      disabled={pending}
      aria-label={`${facility.label} active`}
      onCheckedChange={(next) =>
        startTransition(async () => {
          setActive(next)
          const result = await saveFacility({
            facility_id: facility.id,
            is_active: next,
            idempotency_key: createIdempotencyKey(),
          })
          if ("error" in result) toast.error(result.error)
          else
            toast.success(
              `${facility.label} ${next ? "activated" : "deactivated"}`
            )
        })
      }
    />
  )
}
