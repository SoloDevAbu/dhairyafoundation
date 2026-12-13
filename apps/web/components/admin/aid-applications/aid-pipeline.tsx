import { Fragment } from "react"
import { IconArrowRight } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import {
  AID_STAGES,
  type AidStageKey,
} from "@/lib/admin-aid-applications-content"

import { TONE_SOFT } from "../tone"

type AidPipelineProps = {
  active: AidStageKey | null
  onSelect: (stage: AidStageKey | null) => void
}

/** Clickable stage chips; selecting one filters the table to that stage. */
export function AidPipeline({ active, onSelect }: AidPipelineProps) {
  return (
    <nav
      aria-label="Application pipeline"
      className="rounded-xl bg-card px-4 py-3.5 ring-1 ring-foreground/10"
    >
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
        {AID_STAGES.map((stage, i) => {
          const pressed = active === stage.key
          return (
            <Fragment key={stage.key}>
              {i > 0 ? (
                <li aria-hidden className="text-muted-foreground">
                  <IconArrowRight className="size-4" />
                </li>
              ) : null}
              <li>
                <button
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => onSelect(pressed ? null : stage.key)}
                  className={cn(
                    "inline-flex h-7 items-center rounded-full px-3 text-xs font-semibold whitespace-nowrap transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    stage.tone === "neutral"
                      ? "bg-card text-foreground ring-1 ring-border"
                      : TONE_SOFT[stage.tone],
                    pressed && "ring-2 ring-current",
                    active && !pressed && "opacity-60 hover:opacity-100"
                  )}
                >
                  {stage.label} ({stage.total})
                </button>
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
