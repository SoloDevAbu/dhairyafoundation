import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { cn } from "@workspace/ui/lib/utils"

type DashboardCardProps = {
  title: string
  description?: string
  /** Rendered top-right: a total, a badge or a link. */
  action?: React.ReactNode
  className?: string
  contentClassName?: string
  children: React.ReactNode
}

/** Shared frame for every dashboard panel (charts, lists, breakdowns). */
export function DashboardCard({
  title,
  description,
  action,
  className,
  contentClassName,
  children,
}: DashboardCardProps) {
  return (
    <Card className={cn("h-full sm:[--card-spacing:--spacing(5)]", className)}>
      <CardHeader>
        <CardTitle className="text-base font-semibold">
          <h3>{title}</h3>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className={cn("flex-1 pt-1", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  )
}
