import { IconCircleCheckFilled, IconCircleXFilled } from "@tabler/icons-react"

import type { RiderEligibilityStatus } from "@workspace/shared"

import { TonePill } from "../tone-pill"

const CHECK_LABELS: Record<keyof RiderEligibilityStatus["checks"], string> = {
  account_active: "Account is active",
  rider_approved: "Rider is approved",
  is_online: "Online in the app",
  within_cash_dues_limit: "Cash dues within limit",
  no_active_booking: "Not on another ride",
  location_fresh: "Location updated recently",
  within_service_area: "Inside the service area",
}

/**
 * Whether the dispatcher can send this rider a booking right now, from
 * `get_rider_eligibility_status`, with each check as pass / fail.
 */
export function RiderEligibility({
  eligibility,
}: {
  eligibility: RiderEligibilityStatus | null
}) {
  return (
    <section
      aria-labelledby="eligibility-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="eligibility-heading" className="font-semibold">
          Can receive bookings now?
        </h2>
        {eligibility ? (
          <TonePill tone={eligibility.is_eligible ? "success" : "primary"}>
            {eligibility.is_eligible ? "Yes" : "No"}
          </TonePill>
        ) : null}
      </div>

      {eligibility ? (
        <ul className="grid gap-2">
          {(Object.keys(CHECK_LABELS) as (keyof typeof CHECK_LABELS)[]).map(
            (key) => {
              const pass = eligibility.checks[key]
              return (
                <li key={key} className="flex items-center gap-2.5 text-sm">
                  {pass ? (
                    <IconCircleCheckFilled
                      className="size-5 shrink-0 text-success"
                      aria-hidden
                    />
                  ) : (
                    <IconCircleXFilled
                      className="size-5 shrink-0 text-primary"
                      aria-hidden
                    />
                  )}
                  <span className={pass ? "" : "font-medium"}>
                    {CHECK_LABELS[key]}
                  </span>
                  <span className="sr-only">{pass ? "passed" : "failed"}</span>
                </li>
              )
            }
          )}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          The dispatch checks could not be loaded. Reload the page to try again.
        </p>
      )}

      <p className="border-t pt-3 text-xs text-muted-foreground">
        Checked live when this page loaded. Riders go online and share their
        location from the app.
      </p>
    </section>
  )
}
