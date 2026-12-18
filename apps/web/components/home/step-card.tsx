import { type TablerIcon } from "@tabler/icons-react"

import { Badge } from "@workspace/ui/components/badge"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

type StepCardProps = {
  title: string
  description: string
  icon: TablerIcon
  stepLabel?: string
  highlightStep?: boolean
}

export function StepCard({
  title,
  description,
  icon: Icon,
  stepLabel,
  highlightStep,
}: StepCardProps) {
  return (
    <Card className="h-full gap-4 py-5 [--card-spacing:--spacing(5)] sm:py-6 sm:[--card-spacing:--spacing(6)]">
      <CardHeader>
        <span
          aria-hidden
          className="grid size-9 place-items-center rounded-lg bg-primary-container text-primary"
        >
          <Icon className="size-4.5" />
        </span>
        {stepLabel ? (
          <CardAction>
            <Badge
              variant="secondary"
              className={
                highlightStep
                  ? "bg-success/15 text-success"
                  : "bg-primary-container text-primary"
              }
            >
              {stepLabel}
            </Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardHeader className="gap-1.5">
        <CardTitle className="font-semibold">
          <h3>{title}</h3>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
    </Card>
  )
}
