import { IconBrandWhatsapp, IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { MatchDonor } from "@/lib/admin-donor-outreach-content"

import { formatDate } from "../format"
import { TonePill } from "../tone-pill"

/** One eligible donor with quick Call / WhatsApp actions. */
export function DonorMatchCard({ donor }: { donor: MatchDonor }) {
  const digits = donor.phone.replace(/\D/g, "")

  return (
    <article className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="grid min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-medium">{donor.name}</h3>
          <TonePill tone="primary" size="sm" className="font-mono">
            {donor.bloodGroup}
          </TonePill>
          <TonePill tone={donor.eligible ? "success" : "neutral"} size="sm">
            {donor.eligible ? "Eligible" : "Not eligible yet"}
          </TonePill>
        </div>
        <p className="text-sm text-muted-foreground">
          {donor.area}, {donor.city} · Last donated:{" "}
          <time dateTime={donor.lastDonated}>
            {formatDate(donor.lastDonated)}
          </time>
        </p>
      </div>

      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={`tel:+${digits}`} aria-label={`Call ${donor.name}`}>
            <IconPhone data-icon="inline-start" aria-hidden />
            Call
          </a>
        </Button>
        <Button
          size="sm"
          asChild
          className="bg-success text-white hover:bg-success/90"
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
      </div>
    </article>
  )
}
