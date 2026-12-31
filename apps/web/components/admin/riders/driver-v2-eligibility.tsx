import { IconCircleCheckFilled, IconCircleXFilled } from "@tabler/icons-react"

import type { DriverV2Eligibility as Eligibility } from "@workspace/shared"

import { TonePill } from "../tone-pill"

const CHECK_LABELS: Record<keyof Eligibility["checks"], string> = {
  account_active: "Account is active",
  driver_approved: "Driver is approved",
  within_cash_dues_limit: "Cash dues within limit",
  kyc_documents_verified: "All documents verified",
  portrait_approved: "Driver photo approved",
  primary_ambulance_approved: "Ambulance approved",
  ambulance_photo_approved: "Ambulance photo approved",
  facilities_verified: "Facilities verified",
  service_city_approved: "Service city approved",
  rate_configured: "Rate per km is set",
  working_hours_configured: "Working hours are set",
  requests_enabled: "Requests switched on",
}

/** Whether new city requests reach this driver, with each check. */
export function DriverV2EligibilityCard({
  eligibility,
}: {
  eligibility: Eligibility
}) {
  const receiving = eligibility.is_currently_receiving_requests
  return (
    <section
      aria-labelledby="eligibility-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="eligibility-heading" className="font-semibold">
          Getting requests now?
        </h2>
        <TonePill tone={receiving ? "success" : "primary"}>
          {receiving ? "Yes" : "No"}
        </TonePill>
      </div>
      <ul className="grid gap-2">
        {(Object.keys(CHECK_LABELS) as (keyof typeof CHECK_LABELS)[]).map(
          (key) => {
            const pass = eligibility.checks[key]
            const CheckIcon = pass ? IconCircleCheckFilled : IconCircleXFilled
            return (
              <li key={key} className="flex items-center gap-2.5 text-sm">
                <CheckIcon
                  className={`size-5 shrink-0 ${pass ? "text-success" : "text-primary"}`}
                  aria-hidden
                />
                <span className={pass ? "" : "font-medium"}>
                  {CHECK_LABELS[key]}
                </span>
                <span className="sr-only">{pass ? "passed" : "failed"}</span>
              </li>
            )
          }
        )}
      </ul>
      <p className="border-t pt-3 text-xs text-muted-foreground">
        Checked live when this page loaded. The driver sets working hours and
        switches requests on in the app.
      </p>
    </section>
  )
}
