import { IconAlertTriangle } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { DuplicateMatch } from "@/lib/admin-aid-case-content"

import { formatValue } from "../format"

export function DuplicateAlert({ match }: { match: DuplicateMatch }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3"
    >
      <IconAlertTriangle
        className="size-5 shrink-0 self-start text-warning"
        aria-hidden
      />
      <div className="grid min-w-0 flex-1 gap-0.5 text-sm">
        <p className="font-semibold text-warning">
          Possible Duplicate Detected
        </p>
        <p className="text-foreground/80">
          {match.matchedOn} matches closed application{" "}
          <span className="font-mono font-semibold text-foreground">
            {match.previousId}
          </span>{" "}
          ({formatValue(match.disbursed, "inr")} disbursed {match.ago}).
        </p>
      </div>
      {/* TODO(admin): open a side-by-side comparison with the previous case. */}
      <Button
        type="button"
        size="sm"
        className="bg-warning text-white hover:bg-warning/90"
      >
        Compare Previous Case
      </Button>
    </div>
  )
}
