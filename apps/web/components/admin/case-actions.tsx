import { IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

type CaseActionsProps = {
  phone: string
  /** Label of the primary action, e.g. "Review" or "Assign". */
  primaryLabel: string
  /** Accessible context, e.g. the case id. */
  subject: string
}

/** Call + primary action button pair used by case/request rows. */
export function CaseActions({
  phone,
  primaryLabel,
  subject,
}: CaseActionsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" asChild>
        <a href={`tel:${phone}`} aria-label={`Call about ${subject}`}>
          <IconPhone data-icon="inline-start" aria-hidden />
          Call
        </a>
      </Button>
      {/* TODO(admin): wire to the review / assignment flow. */}
      <Button size="sm" aria-label={`${primaryLabel} ${subject}`}>
        {primaryLabel}
      </Button>
    </div>
  )
}
