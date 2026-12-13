import {
  IconBrandWhatsapp,
  IconBuildingHospital,
  IconFileText,
  IconPhone,
  IconUser,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import type { BloodRequestDetail } from "@/lib/admin-blood-requests-content"

import { formatAgo } from "../format"

export function RequestPatientCard({
  request,
}: {
  request: BloodRequestDetail
}) {
  const digits = request.contact.phone.replace(/\D/g, "")

  return (
    <Card className="sm:[--card-spacing:--spacing(5)]">
      <CardContent className="grid gap-4">
        <div className="flex items-start justify-between gap-4 border-b pb-4">
          <div className="grid gap-0.5">
            <p className="text-xs font-medium text-muted-foreground">Patient</p>
            <h2 className="text-lg font-semibold">
              {request.patient}
              {request.patientAge ? ` (${request.patientAge} yrs)` : null}
            </h2>
            <p className="text-sm text-muted-foreground">
              {request.ward ? `${request.ward} · ` : null}Requested{" "}
              {formatAgo(request.ageMinutes)}
            </p>
          </div>
          <div className="grid shrink-0 place-items-center rounded-xl bg-primary/10 px-3 py-2 text-primary ring-1 ring-primary/20">
            <span className="font-mono text-xl font-bold">
              {request.bloodGroup}
            </span>
            <span className="text-xs font-semibold">
              {request.units} {request.units === 1 ? "Unit" : "Units"}
            </span>
          </div>
        </div>

        <dl className="grid gap-3 text-sm">
          <div className="flex gap-2.5">
            <IconBuildingHospital
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden
            />
            <div className="grid gap-0.5">
              <dt className="text-xs font-semibold">Hospital &amp; City</dt>
              <dd>{request.hospitalFull}</dd>
            </div>
          </div>
          <div className="flex gap-2.5">
            <IconUser
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden
            />
            <div className="grid gap-1.5">
              <dt className="text-xs font-semibold">Contact Person</dt>
              <dd>
                {request.contact.name}
                {request.contact.relation
                  ? ` (${request.contact.relation})`
                  : null}
                {request.contact.phone ? (
                  <>
                    {" · "}
                    <span className="font-mono">{request.contact.phone}</span>
                  </>
                ) : null}
              </dd>
              {digits ? (
                <dd className="flex flex-wrap gap-2">
                  <Button size="sm" asChild>
                    <a href={`tel:+${digits}`}>
                      <IconPhone data-icon="inline-start" aria-hidden />
                      Call Contact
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
                    >
                      <IconBrandWhatsapp data-icon="inline-start" aria-hidden />
                      WhatsApp
                    </a>
                  </Button>
                </dd>
              ) : null}
            </div>
          </div>
        </dl>

        {request.requisition ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-secondary/70 p-3 ring-1 ring-primary/10">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <IconFileText className="size-5" aria-hidden />
              </span>
              <div className="grid min-w-0 gap-0.5">
                <p className="truncate text-xs font-semibold">
                  {request.requisition.fileName}
                </p>
                <p className="text-xs text-muted-foreground">
                  Verified by {request.requisition.verifiedBy}
                </p>
              </div>
            </div>
            {/* TODO(data): open a signed Supabase Storage URL. */}
            <Button type="button" variant="outline" size="sm">
              Preview
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
