import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Progress } from "@workspace/ui/components/progress"
import { cn } from "@workspace/ui/lib/utils"

type DonorStepperProps = {
  steps: readonly string[]
  /** Index of the step being shown. */
  current: number
  /** Go back to an earlier step; later steps are locked until reached. */
  onSelect: (index: number) => void
  /** True once the last step is reached and earlier steps can't be edited. */
  locked?: boolean
}

export function DonorStepper({
  steps,
  current,
  onSelect,
  locked = false,
}: DonorStepperProps) {
  const percent = ((current + 1) / steps.length) * 100

  return (
    <Card className="[--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(6)]">
      <CardContent>
        <nav aria-label="Registration steps">
          <ol className="grid grid-cols-5 gap-1.5 sm:gap-3">
            {steps.map((label, index) => {
              const isCurrent = index === current
              const canGoBack = index < current && !locked
              return (
                <li key={label}>
                  <Button
                    type="button"
                    variant={isCurrent ? "default" : "secondary"}
                    disabled={!isCurrent && !canGoBack}
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => onSelect(index)}
                    className={cn(
                      "h-auto w-full flex-col gap-0.5 rounded-lg px-1 py-2.5 text-xs leading-tight whitespace-normal sm:text-sm",
                      !isCurrent &&
                        "bg-primary-container/60 text-foreground disabled:opacity-100",
                      index > current && "text-muted-foreground"
                    )}
                  >
                    <span>{index + 1}.</span>
                    <span>{label}</span>
                  </Button>
                </li>
              )
            })}
          </ol>
        </nav>
        <Progress
          value={percent}
          aria-label={`Step ${current + 1} of ${steps.length}: ${steps[current]}`}
          className="mt-5 h-2 bg-primary-container/60"
        />
      </CardContent>
    </Card>
  )
}
