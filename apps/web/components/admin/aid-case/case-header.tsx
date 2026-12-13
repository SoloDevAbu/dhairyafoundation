import Link from "next/link"
import {
  IconArrowLeft,
  IconBrandWhatsapp,
  IconPhone,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  AID_STATUS_META,
  URGENCY_META,
} from "@/lib/admin-aid-applications-content"
import type { AidCase } from "@/lib/admin-aid-case-content"

import { TonePill } from "../tone-pill"

export function CaseHeader({ aidCase }: { aidCase: AidCase }) {
  const urgency = URGENCY_META[aidCase.urgency]
  const status = AID_STATUS_META[aidCase.status]
  const digits = aidCase.primaryPhone.replace(/\D/g, "")

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b pb-4">
      <div className="flex min-w-0 items-start gap-3">
        <Button variant="outline" size="icon-lg" asChild>
          <Link
            href="/admin/aid-applications"
            aria-label="Back to applications"
          >
            <IconArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-xl font-semibold sm:text-2xl">
              {aidCase.id}
            </h1>
            <TonePill tone={urgency.tone} size="sm">
              {urgency.label}
            </TonePill>
            <TonePill tone={status.tone} size="sm">
              {status.label}
            </TonePill>
          </div>
          <p className="truncate text-sm text-muted-foreground">
            {aidCase.patient} · {aidCase.treatment} · {aidCase.hospitalFull}
          </p>
        </div>
      </div>

      {digits ? (
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a href={`tel:+${digits}`}>
              <IconPhone data-icon="inline-start" aria-hidden />
              Call Family
            </a>
          </Button>
          <Button asChild className="bg-success text-white hover:bg-success/90">
            <a
              href={`https://wa.me/${digits}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconBrandWhatsapp data-icon="inline-start" aria-hidden />
              WhatsApp
            </a>
          </Button>
        </div>
      ) : null}
    </header>
  )
}
