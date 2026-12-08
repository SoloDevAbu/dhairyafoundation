import {
  IconBrandWhatsapp,
  IconCheck,
  IconPhone,
  IconUserCheck,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { cn } from "@workspace/ui/lib/utils"

import type { MatchedDonor } from "@/lib/admin-blood-requests-content"

import { formatDate } from "../format"
import { TonePill } from "../tone-pill"

export type RankedDonor = MatchedDonor & {
  daysSince: number
  eligible: boolean
}

export function MatchedDonorCard({
  donor,
  selected,
  onSelectedChange,
  contacted,
  onMarkContacted,
}: {
  donor: RankedDonor
  selected: boolean
  onSelectedChange: (next: boolean) => void
  contacted: boolean
  onMarkContacted: () => void
}) {
  const digits = donor.phone.replace(/\D/g, "")
  const ready = donor.eligible && donor.available

  return (
    <article
      className={cn(
        "flex gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10",
        selected && "ring-primary/40"
      )}
    >
      <Checkbox
        className="mt-1"
        checked={selected}
        disabled={!ready}
        onCheckedChange={(v) => onSelectedChange(v === true)}
        aria-label={`Select ${donor.name} for outreach`}
      />
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{donor.name}</h3>
            <TonePill tone="primary" size="sm" className="font-mono">
              {donor.bloodGroup}
            </TonePill>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <TonePill tone={donor.eligible ? "success" : "warning"} size="sm">
              {donor.eligible ? "Eligible" : "Not yet eligible"}
            </TonePill>
            <TonePill
              tone={donor.available && donor.eligible ? "primary" : "neutral"}
              size="sm"
            >
              {donor.available ? "Available" : "Unavailable"}
            </TonePill>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {donor.area}, {donor.city} ·{" "}
          <span className="font-semibold text-foreground">
            {donor.distanceKm} km away
          </span>{" "}
          · Last donated:{" "}
          <time dateTime={donor.lastDonated}>
            {formatDate(donor.lastDonated)}
          </time>{" "}
          ({donor.daysSince} days ago)
        </p>
        {ready ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <a href={`tel:+${digits}`} aria-label={`Call ${donor.name}`}>
                <IconPhone data-icon="inline-start" aria-hidden />
                Call
              </a>
            </Button>
            <Button
              variant="outline"
              size="sm"
              asChild
              className="border-success/40 text-success hover:bg-success/10 hover:text-success"
            >
              <a
                href={`https://wa.me/${digits}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`WhatsApp ${donor.name}`}
              >
                <IconBrandWhatsapp data-icon="inline-start" aria-hidden />
                WhatsApp
              </a>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={contacted}
              className={cn(
                contacted && "bg-success/10 text-success disabled:opacity-100"
              )}
              onClick={onMarkContacted}
            >
              {contacted ? (
                <IconCheck data-icon="inline-start" aria-hidden />
              ) : (
                <IconUserCheck data-icon="inline-start" aria-hidden />
              )}
              {contacted ? "Contacted" : "Mark contacted"}
            </Button>
          </div>
        ) : null}
      </div>
    </article>
  )
}
