import { IconCheck } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Progress } from "@workspace/ui/components/progress"
import { cn } from "@workspace/ui/lib/utils"

type SignupStepperProps = {
  /** Numbered steps, then one final unnumbered screen (the donor card). */
  steps: readonly { label: string; title: string }[]
  /** Index of the screen being shown. */
  current: number
  /** Go back to an earlier step; later steps stay locked until reached. */
  onSelect: (index: number) => void
}

export function SignupStepper({
  steps,
  current,
  onSelect,
}: SignupStepperProps) {
  const numbered = steps.length - 1
  const isDone = current === numbered
  // Share of numbered steps already finished: 0% on the first step, 100%
  // only once every step is done.
  const percent = Math.round((Math.min(current, numbered) / numbered) * 100)
  const heading = isDone
    ? `All ${numbered} steps done · ${steps[current]?.title}`
    : `Step ${current + 1} of ${numbered} · ${steps[current]?.title}`

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardContent className="grid gap-4">
        <div className="flex items-baseline justify-between gap-4 text-sm font-semibold">
          <p>{heading}</p>
          <p className="shrink-0 text-primary">{percent}%</p>
        </div>
        <Progress
          value={percent}
          aria-label={heading}
          className="h-2.5 bg-primary-container/60"
        />
        <nav aria-label="Sign-up steps">
          <ol className="flex flex-wrap gap-2">
            {steps.map(({ label }, index) => {
              const isCurrent = index === current
              const isPast = index < current
              const canGoBack = isPast && !isDone
              return (
                <li key={label}>
                  <Button
                    type="button"
                    size="sm"
                    variant={isCurrent ? "default" : "outline"}
                    disabled={!isCurrent && !canGoBack}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => onSelect(index)}
                    className={cn(
                      "h-9 rounded-lg px-3.5 font-semibold disabled:opacity-100",
                      !isCurrent && "bg-card",
                      index > current && "text-muted-foreground"
                    )}
                  >
                    {isPast ? (
                      <IconCheck className="text-success" aria-hidden />
                    ) : null}
                    {index < numbered ? `${index + 1}. ${label}` : label}
                  </Button>
                </li>
              )
            })}
          </ol>
        </nav>
      </CardContent>
    </Card>
  )
}
