import { useId, useMemo, useState } from "react"
import { toast } from "sonner"

import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { DONOR_MIN_GAP_DAYS } from "@workspace/shared/constants"

import type { BloodRequestDetail } from "@/lib/admin-blood-requests-content"

import { DashboardCard } from "../dashboard-card"
import { MatchedDonorCard, type RankedDonor } from "./matched-donor-card"
import { SmsComposer } from "./sms-composer"

const DAY_MS = 86_400_000
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)

/** Eligible first, then nearest. */
function rankDonors(request: BloodRequestDetail): RankedDonor[] {
  return request.donors
    .map((d) => {
      const daysSince = daysBetween(d.lastDonated, request.requestedOn)
      return {
        ...d,
        daysSince,
        eligible: daysSince >= DONOR_MIN_GAP_DAYS[d.gender],
      }
    })
    .sort(
      (a, b) =>
        Number(b.eligible && b.available) - Number(a.eligible && a.available) ||
        a.distanceKm - b.distanceKm
    )
}

export function MatchingDonorsPanel({
  request,
}: {
  request: BloodRequestDetail
}) {
  const id = useId()
  const [widen, setWiden] = useState(false)
  const ranked = useMemo(() => rankDonors(request), [request])
  const visible = ranked.filter((d) => widen || !d.nearby)

  const [selected, setSelected] = useState(
    () =>
      new Set(ranked.filter((d) => d.eligible && d.available).map((d) => d.id))
  )
  const [contacted, setContacted] = useState<Set<string>>(() => new Set())

  const toggle = (set: Set<string>, key: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(key)
    else next.delete(key)
    return next
  }

  return (
    <DashboardCard
      title={`Matching Donors (${request.bloodGroup} · ${widen ? `${request.city} + nearby` : request.city})`}
      description={`Sorted by eligibility (${DONOR_MIN_GAP_DAYS.male}+ days) & distance from ${request.hospital}`}
      action={
        <div className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 ring-1 ring-border">
          <Checkbox
            id={`${id}-widen`}
            checked={widen}
            onCheckedChange={(v) => setWiden(v === true)}
          />
          <Label htmlFor={`${id}-widen`} className="text-xs font-semibold">
            Widen to nearby cities
          </Label>
        </div>
      }
      contentClassName="grid gap-3"
    >
      <SmsComposer request={request} widen={widen} onWidenChange={setWiden} />

      {visible.length > 0 ? (
        <ul className="grid gap-3" aria-label="Matching donors">
          {visible.map((d) => (
            <li key={d.id}>
              <MatchedDonorCard
                donor={d}
                selected={selected.has(d.id)}
                onSelectedChange={(on) =>
                  setSelected((s) => toggle(s, d.id, on))
                }
                contacted={contacted.has(d.id)}
                onMarkContacted={() => {
                  // TODO(data): insert an outreach_log row.
                  setContacted((s) => toggle(s, d.id, true))
                  toast.success(`${d.name} marked as contacted`)
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No matching donors yet. Try widening to nearby cities.
        </p>
      )}
    </DashboardCard>
  )
}
